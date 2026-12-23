import { ContainerDrift } from '@cli/services/updater/container-drift';
import { ContainerReplacement } from '@cli/services/updater/container-replacement';
import { ComposeContainerBody } from '@cli/services/updater/compose/compose-container-body';
import { IContainerSummary } from '@cli/services/updater/interfaces/container-summary.interface';
import { IDockerEngine } from '@cli/services/updater/interfaces/docker-engine.interface';

/**
 * The rest of the deployment brought to what the release's compose files declare, once its apps run the
 * new version: what `docker compose up` would do on that machine, and what a self-updating one never got.
 *
 * - A service the release adds (and `COMPOSE_PROFILES` enables) is started.
 * - A running service whose settings differ from its definition — the database's log driver, the edge's
 *   memory limit, redis's command — is recreated, and ONLY then. Its data is in named volumes, which
 *   the new container mounts again. It is kept aside until the new one stays up, and put back if not.
 * - A one-shot (`restart: "no"`, the database secret) that already ran on this release's image is left
 *   alone. One that ran on an older image is removed: it has done its work, and a stopped container is
 *   what kept that version's ~3 GB on the disk long after every app had moved on. A later `docker
 *   compose up` runs it again, which a one-shot is written to survive.
 *
 * The edge goes last: it is what visitors reach, and everything behind it is in place by then. It holds
 * the public ports, so replacing it refuses every visitor for seconds — a rolling update, whose promise
 * is that nobody notices, therefore leaves a RUNNING edge as it is and reports it, so the operator sees
 * which version still holds the ports. Its old image stays on the disk; a restart update, whose gap the operator chose, moves it to the release. A service
 * that cannot be converged is reported and keeps serving as it was; the update itself stands.
 */
export class ServiceConvergence {
  private static readonly SERVICE_LABEL = 'com.docker.compose.service';
  private static readonly PROJECT_LABEL = 'com.docker.compose.project';
  private static readonly LAST = 'edge';
  /** A recreated service must still be running this many checks later (a database on the wrong data exits). */
  private static readonly SETTLE_CHECKS = 5;
  private static readonly SETTLE_INTERVAL_MS = 2000;
  private static readonly HEALTH_CHECKS = 30;

  private readonly replacement: ContainerReplacement;

  constructor(
    private readonly engine: IDockerEngine,
    private readonly source: ComposeContainerBody,
    /** Services the update itself replaced, and the updater, which hands itself over. */
    private readonly managed: string[],
    private readonly onStep: (step: string) => void,
    /** A rolling update: whatever holds the public ports is not touched. */
    private readonly keepsEdge: boolean,
    private readonly pause: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {
    this.replacement = new ContainerReplacement(engine);
  }

  /** Each service it could not bring to its definition, with why; empty when everything matches. */
  async run(): Promise<string[]> {
    const project = this.source.project;
    const containers = await this.engine.listContainers([`${ServiceConvergence.PROJECT_LABEL}=${project.name}`]);
    const services = project.activeServices().filter((service) => !this.managed.includes(service))
      .sort((a, b) => Number(a === ServiceConvergence.LAST) - Number(b === ServiceConvergence.LAST));
    const problems: string[] = [];
    for (const service of services) {
      try {
        const left = await this.converge(service, containers);
        if (!left) continue;
        this.onStep(`Leaving ${left}`);
        problems.push(left);
      } catch (error) {
        const problem = `${service}: ${(error as Error).message}`;
        this.onStep(`Could not bring ${problem}`);
        problems.push(problem);
      }
    }
    return problems;
  }

  /** What it left as it was on purpose, in words for the operator; nothing when the service matches now. */
  private async converge(service: string, containers: IContainerSummary[]): Promise<string | void> {
    const definition = this.source.project.service(service);
    const oneShot = String(definition.restart ?? 'no') === 'no';
    const current = containers.filter((container) => ServiceConvergence.serviceOf(container) === service
      && !container.Names.some((name) => name.endsWith(ContainerReplacement.ASIDE_SUFFIX)))[0];
    if (!current) return this.add(service, containers, oneShot);
    const running = await this.engine.inspect(current.Id);
    const { body } = await this.source.build(service, running.Name.replace(/^\//, ''), 1, running);
    if (oneShot) return this.retire(service, current, String(body.Image));

    await this.ensureImage(String(body.Image));
    const drift = ContainerDrift.differences(body, running, await this.engine.imageDefaults(String(body.Image)));
    if (!drift.length) return;
    if (service === ServiceConvergence.LAST && this.keepsEdge && current.State === 'running') {
      return `the edge on ${current.Image}, because replacing it closes the public ports for seconds; to move it, set Settings → Infrastructure → Deployments to restart for one update`;
    }

    this.onStep(`Recreating ${service} for its changed ${drift.join(', ')}`);
    const replaced = await this.replacement.replace(service, current.Id, this.source);
    if (!(await this.settled(replaced.replacementId))) {
      await this.replacement.restore(replaced);
      throw new Error('the new container did not stay up, so the previous one is serving again');
    }
    await this.replacement.discard(replaced);
  }

  /** A one-shot that ran on an older image, removed so that image can go; one still running is left to finish. */
  private async retire(service: string, current: IContainerSummary, image: string): Promise<void> {
    if (current.State === 'running' || current.Image === image) return;
    this.onStep(`Removing ${service}, which already ran on ${current.Image}`);
    await this.engine.remove(current.Id);
  }

  /** A service the deployment did not run before: started under compose's own labels, as `up` would. */
  private async add(service: string, containers: IContainerSummary[], oneShot: boolean): Promise<void> {
    const template = containers.find((container) => this.managed.includes(ServiceConvergence.serviceOf(container)));
    if (!template) throw new Error('no platform container runs to take the deployment folder from');
    const workingDir = template.Labels[ComposeContainerBody.WORKING_DIR_LABEL] ?? '';
    if (!workingDir.startsWith('/')) throw new Error(`${template.Names[0]} does not say which folder compose started it from`);
    const name = `${this.source.project.name}-${service}-1`;
    const labels = { ...template.Labels, [ServiceConvergence.SERVICE_LABEL]: service };
    const { body, extraNetworks } = this.source.body(service, name, 1, labels, workingDir);
    await this.ensureImage(String(body.Image));

    this.onStep(`Starting ${service}, which the release adds`);
    const id = await this.engine.createContainer(name, body);
    for (const [network, endpoint] of extraNetworks) await this.engine.connectNetwork(network, id, endpoint);
    await this.engine.start(id);
    if (!oneShot && !(await this.settled(id))) throw new Error('it was started but did not stay up');
  }

  /** A third-party image (`postgres:16-alpine`) a release moves to is downloaded first, like `up` would. */
  private async ensureImage(image: string): Promise<void> {
    if (await this.engine.hasImage(image)) return;
    const colon = image.lastIndexOf(':');
    const tagged = colon > image.lastIndexOf('/');
    const error = await this.engine.pull(tagged ? image.slice(0, colon) : image, tagged ? image.slice(colon + 1) : 'latest');
    if (error) throw new Error(`could not download ${image} — ${error}`);
  }

  /**
   * Up, and still up a while later; with a healthcheck, healthy. Docker reports a container in a crash
   * loop as `Running` (with `Restarting` set) between attempts, so a restart — or any restart counted
   * since it started — is a failure, not a pass.
   */
  private async settled(id: string): Promise<boolean> {
    let checks = 0;
    for (let attempt = 0; attempt < ServiceConvergence.HEALTH_CHECKS; attempt++) {
      const inspected = await this.engine.inspect(id);
      const state = inspected.State as Record<string, any>;
      if (!state.Running || state.Restarting || (inspected.RestartCount ?? 0) > 0) return false;
      const health = state.Health?.Status;
      if (health === 'unhealthy') return false;
      if ((health === undefined || health === 'healthy') && ++checks >= ServiceConvergence.SETTLE_CHECKS) return true;
      await this.pause(ServiceConvergence.SETTLE_INTERVAL_MS);
    }
    return false;
  }

  private static serviceOf(container: IContainerSummary): string {
    return container.Labels[ServiceConvergence.SERVICE_LABEL] ?? '';
  }
}
