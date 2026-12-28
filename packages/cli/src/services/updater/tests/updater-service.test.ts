import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { UpdaterService } from '@cli/services/updater/updater-service';
import { InMemoryDockerEngine } from '@cli/services/updater/tests/in-memory-docker-engine';
import { UpdaterHandover } from '@cli/services/updater/updater-handover';
import { ComposeDirectory } from '@cli/services/updater/compose/compose-directory';
import { EnvVersionFile } from '@cli/services/updater/env-version-file';
import { DeployFolderFixture } from '@cli/services/updater/tests/deploy-folder-fixture';
import { DeploymentLock } from '@cli/services/deploy/deployment-lock';
import { LocalDeploymentLock } from '@cli/services/updater/local-deployment-lock';

const REG = 'ghcr.io/fromcode119/framework-';

/** The api as the updater sees it: a plan, a place to report, and a health answer (`serving`). */
class FakeApi {
  reported: any[] = [];
  constructor(public next: { current: string; target: string; reason: string }, public serving: string) {}
  async plan() { return this.next; }
  async report(status: any) { this.reported.push(status); return true; }
  async reportUntilStored(status: any) { return this.report(status); }
  async reports(version: string) { return version.replace(/^v/, '') === this.serving; }
}

const setup = (serving: string) => {
  const engine = new InMemoryDockerEngine();
  for (const [service, image] of [['api', 'api'], ['admin', 'admin'], ['frontend', 'frontend'], ['gateway', 'gateway']]) {
    engine.add(service, `${REG}${image}:v0.2.391`);
    engine.published.add(`${REG}${image}:v0.2.392`);
  }
  const api = new FakeApi({ current: '0.2.391', target: '0.2.392', reason: 'automatic' }, serving);
  const folder = DeployFolderFixture.older('v0.2.391');
  const file = new EnvVersionFile(path.join(folder, '.env'));
  const directory = new ComposeDirectory(folder);
  return { engine, api, file, folder, directory, updater: new UpdaterService(engine, api as any, file, directory, 'site') };
};

/** The same, with the updater running as a container of the project on `updaterTag`. */
const withUpdater = (serving: string, updaterTag = 'v0.2.391') => {
  const base = setup(serving);
  const selfId = base.engine.add('updater', `${REG}gateway:${updaterTag}`);
  const updater = new UpdaterService(base.engine, base.api as any, base.file, base.directory, 'site', new UpdaterHandover(base.engine, 'site', selfId, base.folder));
  return { ...base, selfId, updater };
};
const updaters = (engine: InMemoryDockerEngine) =>
  [...engine.containers.entries()].filter(([, c]) => c.labels['com.docker.compose.service'] === 'updater');

describe('UpdaterService', () => {
  it('does not take again, automatically, a version that just rolled back', async () => {
    const { updater, engine, api } = setup('0.2.391');

    await updater.tick();
    const createdAfterFirst = engine.created.length;
    await updater.tick();

    expect(createdAfterFirst).toBeGreaterThan(0);
    expect(engine.created.length).toBe(createdAfterFirst);
    expect(api.reported.at(-1).state).toBe('rolledBack');
  });

  it('says it is updating before its first step, and goes on saying so while a step takes long', async () => {
    const { updater, engine, api } = setup('0.2.392');
    let finishPull!: () => void;
    engine.pull = () => new Promise((resolve) => { finishPull = () => resolve('unreachable'); });

    const update = updater.tick();
    await vi.waitFor(() => expect(finishPull).toBeTypeOf('function'));
    expect(api.reported[0]).toMatchObject({ state: 'updating', to: '0.2.392', step: '' });
    const before = api.reported.length;
    await updater.tick();
    expect(api.reported.slice(before)).toMatchObject([{ state: 'updating', to: '0.2.392' }]);

    finishPull();
    await update;
    expect(api.reported.at(-1).state).toBe('failed');
  });

  it('does try it again when an operator asks for it', async () => {
    const { updater, engine, api } = setup('0.2.391');
    await updater.tick();
    const createdAfterFirst = engine.created.length;

    api.next = { current: '0.2.391', target: '0.2.392', reason: 'requested' };
    await updater.tick();

    expect(engine.created.length).toBeGreaterThan(createdAfterFirst);
  });

  it('starts itself on the version it installed and stops acting', async () => {
    const { updater, engine, api } = withUpdater('0.2.392');

    await updater.tick();

    expect(api.reported.at(-1).state).toBe('succeeded');
    const running = updaters(engine).filter(([, c]) => c.running).map(([, c]) => `${c.name} ${c.image}`);
    expect(running).toEqual([`site-updater-1 ${REG}gateway:v0.2.391`, `site-updater-2 ${REG}gateway:v0.2.392`]);
    // Handed over: the old one no longer polls, even when a newer version is offered.
    api.next = { current: '0.2.392', target: '0.2.393', reason: 'requested' };
    const reports = api.reported.length;
    await updater.tick();
    expect(api.reported.length).toBe(reports);
  });

  it('keeps how the apps were replaced, and why, in the finished report', async () => {
    const { updater, api } = withUpdater('0.2.392');

    await updater.tick();

    const done = api.reported.at(-1);
    expect(done.state).toBe('succeeded');
    expect(['rolling', 'restart']).toContain(done.deployMode);
    expect(done.deployReason).not.toBe('');
    expect(done.steps.some((step: string) => step.startsWith('Deploy mode:'))).toBe(true);
  });

  it('starts its successor as the release\'s compose files declare the updater service', async () => {
    const { updater, engine } = withUpdater('0.2.392');

    await updater.tick();

    const successor = engine.created.find((c) => c.name === 'site-updater-2')!.body;
    expect(successor.Image).toBe(`${REG}gateway:v0.2.392`);
    expect(successor.Cmd).toEqual(['node', 'packages/cli/dist/bin.js', 'system', 'updater']);
    expect(successor.User).toBe('root');
    expect(successor.HostConfig.Binds).toEqual(expect.arrayContaining(['/var/run/docker.sock:/var/run/docker.sock', '/opt/apps/site/deploy:/app/deploy-project']));
  });

  it('retires the updater it replaced as it starts, before it acts', async () => {
    const { updater, engine, folder } = withUpdater('0.2.392');
    await updater.tick();
    const [successorId] = updaters(engine).find(([, c]) => c.name === 'site-updater-2')!;

    await new UpdaterService(engine, new FakeApi({ current: '0.2.392', target: '', reason: 'current' }, '0.2.392') as any, {} as any, new ComposeDirectory(folder), 'site',
      new UpdaterHandover(engine, 'site', successorId, folder)).retirePredecessors();

    expect(updaters(engine).map(([, c]) => `${c.name} ${c.image} ${c.running}`)).toEqual([`site-updater-2 ${REG}gateway:v0.2.392 true`]);
  });

  it('does not hand over after an update that rolled back', async () => {
    const { updater, engine, api } = withUpdater('0.2.391');

    await updater.tick();

    expect(api.reported.at(-1).state).toBe('rolledBack');
    expect(updaters(engine).map(([, c]) => c.name)).toEqual(['site-updater-1']);
  });

  it('does not start a second copy of an updater already on the installed version', async () => {
    const { updater, engine } = withUpdater('0.2.392', 'v0.2.392');

    await updater.tick();

    expect(updaters(engine).map(([, c]) => c.name)).toEqual(['site-updater-1']);
  });

  it('keeps the running updater in charge, and leaves no stray container, when its successor will not start', async () => {
    const { updater, engine, api } = withUpdater('0.2.392');
    const start = engine.start.bind(engine);
    engine.start = async (id: string) => {
      if (engine.containers.get(id)!.labels['com.docker.compose.service'] === 'updater') throw new Error('exited with code 1');
      return start(id);
    };

    await updater.tick();

    expect(updaters(engine).map(([, c]) => `${c.name} ${c.running}`)).toEqual(['site-updater-1 true']);
    api.next = { current: '0.2.392', target: '0.2.393', reason: 'automatic' };
    const reports = api.reported.length;
    await updater.tick();
    expect(api.reported.length).toBeGreaterThan(reports);
  });

  it('stays running after it handed over, so its container is not started again as a second updater', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const { updater, engine } = withUpdater('0.2.392');
      updater.start();
      await vi.waitFor(() => expect(updaters(engine)).toHaveLength(2));
      await new Promise((resolve) => setImmediate(resolve));

      expect(vi.getTimerCount()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('frees the folder from the mark of an updater it retired, and never from the deploy command\'s', async () => {
    for (const [owner, left] of [[DeploymentLock.UPDATER, ''], [DeploymentLock.CLI, DeploymentLock.CLI]]) {
      const { updater, engine, api, folder } = withUpdater('0.2.392');
      await updater.tick();
      const [successorId] = updaters(engine).find(([, c]) => c.name === 'site-updater-2')!;
      new LocalDeploymentLock(folder, owner).acquire();

      const lock = new LocalDeploymentLock(folder);
      await new UpdaterService(engine, api as any, {} as any, new ComposeDirectory(folder), 'site',
        new UpdaterHandover(engine, 'site', successorId, folder), lock).retirePredecessors();

      expect(lock.acquire()).toBe(left);
    }
  });

  it('waits while the deploy command holds the deployment folder, and installs once it is free', async () => {
    const base = setup('0.2.392');
    const lock = new LocalDeploymentLock(base.folder);
    const updater = new UpdaterService(base.engine, base.api as any, base.file, base.directory, 'site', null, lock);
    expect(new LocalDeploymentLock(base.folder, DeploymentLock.CLI).acquire()).toBe('');

    await updater.tick();
    expect(base.engine.created.length).toBe(0);

    lock.release();
    await updater.tick();
    expect(base.engine.created.length).toBeGreaterThan(0);
    expect(lock.acquire()).toBe('');
  });
});
