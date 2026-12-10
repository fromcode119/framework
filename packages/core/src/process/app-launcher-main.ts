import { mkdtempSync, rmSync } from 'fs';
import { createRequire } from 'module';
import os from 'os';
import path from 'path';
import { SystemConstants } from '@core/constants/system.constants';
import { InternalServiceSecret } from '@core/security/internal-service-secret';
import { StorefrontFrontProcess } from '@core/process/storefront-front-process';
import { PrivilegeDrop } from '@core/process/privilege-drop';
import { ProcessEntry } from '@core/process/process-entry';
import { FrontendWarmup } from '@core/process/frontend-warmup';
import { PublicServerHandover } from '@core/process/public-server-handover';
import { ApplicationUrlUtils } from '@core/utils/application-url-utils';

/**
 * Starts a Next app (admin or frontend) the way the container needs it started: as root for one
 * fork, then as the unprivileged user. `next start` cannot do that itself, so this is what the two
 * apps' `start` scripts run instead.
 *
 *   node app-launcher-main.js --app frontend [--dir <app dir>] [--port 3000] [--hostname 0.0.0.0]
 *
 * The frontend gets the privileged spawner (its theme render hosts run as their own user); the admin
 * runs no guest code and gets none. Both then start Next in this very process, so the spawner client
 * published on `globalThis` is right there for the Next-bundled render host to find.
 *
 * The frontend starts on a warm-up port, renders every site once (`FrontendWarmup`), and only then
 * takes the public one — so a new container in a rolling deploy refuses visitors until its sites are
 * warm, the gateway sends them to the old one meanwhile, and the deploy, which waits for the public
 * port to answer, retires the old one only after that.
 */
@ProcessEntry.start('app-launcher')
export class AppLauncherMain {
  static async main(argv: string[]): Promise<void> {
    const app = AppLauncherMain.flag(argv, '--app');
    if (app !== 'frontend' && app !== 'admin') throw new Error('--app must be "frontend" or "admin"');
    const dir = path.resolve(AppLauncherMain.flag(argv, '--dir') || process.cwd());
    const port = Number(AppLauncherMain.flag(argv, '--port') || process.env.PORT || 3000);
    const hostname = AppLauncherMain.flag(argv, '--hostname') || '0.0.0.0';

    // The shared secret, read while this process can still read whatever the api left (the file may be owner-only).
    if (app === 'frontend') InternalServiceSecret.resolve();
    // The native front starts first, still as root: it forks its own spawner before it drops root (see StorefrontFrontProcess).
    const nativeFront = app === 'frontend' && AppLauncherMain.frontendServer() === 'front' ? StorefrontFrontProcess.begin(dir) : null;
    await PrivilegeDrop.perform({ runAs: SystemConstants.PROCESS_ISOLATION.RUN_AS_USER, withSpawner: app === 'frontend' });

    // Next's own `start` command, resolved from the APP's directory so it is the app's Next version.
    const appRequire = createRequire(path.join(dir, 'package.json'));
    const { nextStart } = appRequire('next/dist/cli/next-start') as { nextStart: (options: { port: number; hostname: string }, directory: string) => Promise<void> };
    if (app !== 'frontend') {
      ApplicationUrlUtils.recordOwnPorts([port]);
      await nextStart({ port, hostname }, dir);
      return;
    }
    const warmUp = FrontendWarmup.listen(port, hostname);
    const privatePort = warmUp.port;
    ApplicationUrlUtils.recordOwnPorts([port, privatePort]);
    const planDir = nativeFront ? mkdtempSync(path.join(os.tmpdir(), 'fc-plan-')) : null;
    // The directory is this process's own; it goes when the process does, so a restart does not leave one behind.
    // A stop (`docker stop`, a restart) arrives as a signal, which ends a process without an `exit` event, so the
    // signals leave through `process.exit` and the cleanup runs for them too.
    if (planDir) {
      process.once('exit', () => rmSync(planDir, { recursive: true, force: true }));
      for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => process.exit(0));
    }
    const planSocket = planDir ? path.join(planDir, 'plan.sock') : undefined;
    const servers = await PublicServerHandover.capture(() => AppLauncherMain.startFrontend(warmUp, dir, nextStart, planSocket));
    const next = PublicServerHandover.listeningOn(servers, privatePort);
    if (!next) throw new Error(`The frontend did not start on its private port ${privatePort}.`);
    const apiBase = ApplicationUrlUtils.getServerApiBaseUrlCandidates()[0] || '';
    if (nativeFront && planSocket) {
      // When the api plans, the front warms the sites itself (it translates and starts their programs), then takes
      // visitors; otherwise this process warms them through its own server first, as for a Node server.
      const planApi = await StorefrontFrontProcess.awaitPlanApi(apiBase);
      if (!planApi) await new FrontendWarmup(apiBase, privatePort).run();
      nativeFront.open(`${hostname}:${port}`, `127.0.0.1:${privatePort}`, planSocket, planApi, planApi ? StorefrontFrontProcess.warmUp(apiBase) : null);
      console.log(`[app-launcher] frontend takes visitors on ${hostname}:${port} through the storefront front`);
      return;
    }
    await new FrontendWarmup(apiBase, privatePort).run();
    await PublicServerHandover.open(next, port, hostname);
    console.log(`[app-launcher] frontend takes visitors on ${hostname}:${port}`);
  }

  /**
   * Which server answers the storefront (`FRONTEND_SERVER`): `next` (default), `direct` (the same code without
   * Next, built by `build:frontend-direct`), or `front` (the native front takes the visitors and passes what it
   * does not answer itself to the direct server on the private port).
   */
  private static frontendServer(): string {
    const value = String(process.env.FRONTEND_SERVER || '').trim().toLowerCase();
    return value === 'direct' || value === 'front' ? value : 'next';
  }

  private static async startFrontend(
    listen: { port: number; hostname: string },
    dir: string,
    nextStart: (options: { port: number; hostname: string }, directory: string) => Promise<void>,
    planSocket?: string,
  ): Promise<void> {
    if (AppLauncherMain.frontendServer() === 'next') return nextStart(listen, dir);
    const bundle = path.join(dir, 'dist-direct', 'server.cjs');
    const { DirectFrontend } = createRequire(path.join(dir, 'package.json'))(bundle) as {
      DirectFrontend: { start: (options: { port: number; hostname: string }, appDirectory: string, planSocket?: string) => Promise<unknown> };
    };
    await DirectFrontend.start(listen, dir, planSocket);
  }

  private static flag(argv: string[], name: string): string {
    const index = argv.indexOf(name);
    return index >= 0 ? String(argv[index + 1] ?? '') : '';
  }
}
