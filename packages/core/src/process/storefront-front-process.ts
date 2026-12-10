import { ChildProcess, spawn } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';
import { NativeProgramRoot } from '@core/process/native-program-root';
import { StorefrontServerEnvironment } from '@core/process/storefront-server-environment';
import { IStorefrontPlanApi } from '@core/process/interfaces/storefront-plan-api.interface';
import { IStorefrontWarmUp } from '@core/process/interfaces/storefront-warm-up.interface';
import { FrontendWarmup } from '@core/process/frontend-warmup';
import { InternalServiceSecret } from '@core/security/internal-service-secret';
import { InternalServiceSecretFile } from '@core/security/internal-service-secret-file';
import { ProjectPaths } from '@core/config/paths';
import { SystemConstants } from '@core/constants/system.constants';
import { InternalServiceAuth } from '@core/security/internal-service-auth';
import { ApiPathUtils } from '@core/api/api-path-utils';
import { RouteConstants } from '@core/constants/route.constants';

/**
 * The native storefront front as the launcher runs it. It is started BEFORE the launcher gives up root, because it
 * forks its own privileged spawner first and then drops root itself (`FC_SPAWNER_*` tell it how); a child started after
 * the launcher's own drop could never be root. It then waits for `open`, which the launcher sends once the sites are
 * warm, so a new container refuses visitors until then exactly as the Node server does. The pipe to its stdin is its
 * lifeline: when the launcher is gone the front sees the end of it and exits.
 */
export class StorefrontFrontProcess {
  /** The `STOREFRONT_PLAN_SOURCE` value that keeps every plan in the storefront. */
  static readonly STOREFRONT_PLANS = 'storefront';

  private constructor(private readonly child: ChildProcess) {}

  static begin(dir: string): StorefrontFrontProcess {
    const binary = process.env.STOREFRONT_SERVER_BIN || path.join(dir, 'dist-direct', 'storefront-server');
    if (!existsSync(binary)) throw new Error(`FRONTEND_SERVER=front, but the storefront front is not at ${binary}.`);
    const child = spawn(binary, ['--await-open', '--app', dir], {
      stdio: ['pipe', 'inherit', 'inherit'],
      env: { ...process.env, ...StorefrontServerEnvironment.spawner() },
    });
    // This process ends when the front does, so the container notices.
    child.on('exit', (code) => process.exit(code ?? 1));
    return new StorefrontFrontProcess(child);
  }

  /**
   * Lets the front take visitors on `listen`, passing what it does not answer to `upstream`, asking plans of the api
   * first (`planApi`, when given) and on `planSocket` for what the api declines. The programs directory is named now,
   * not at start: it is the app user's own, which this process only is after it gave up root. `secretFile` is where the
   * api writes the internal secret, which the front reads for its internal endpoints while it was handed none.
   */
  open(listen: string, upstream: string, planSocket: string, planApi: IStorefrontPlanApi | null, warmUp: IStorefrontWarmUp | null = null): void {
    this.child.stdin?.write(`${JSON.stringify({ listen, upstream, planSocket, programs: NativeProgramRoot.path(), planApi, warmUp, secretFile: InternalServiceSecretFile.pathIn(ProjectPaths.getDataDir()) })}\n`);
  }

  /**
   * `planApi`, waited for while the api has not yet written the shared secret (it does on its first boot, and compose
   * starts both together), for as long as the warm-up waits for the api. Null as `planApi` says, or when the wait ends.
   */
  static async awaitPlanApi(apiBase: string, now: () => number = Date.now, pause: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms))): Promise<IStorefrontPlanApi | null> {
    if (String(process.env.STOREFRONT_PLAN_SOURCE || '').trim().toLowerCase() === StorefrontFrontProcess.STOREFRONT_PLANS || !apiBase) return null;
    const until = now() + FrontendWarmup.API_WAIT_MS;
    while (!InternalServiceSecret.resolve() && now() < until) await pause(FrontendWarmup.API_RETRY_MS);
    return StorefrontFrontProcess.planApi(apiBase);
  }

  /**
   * What the front reads to warm every site before it takes visitors, as `FrontendWarmup` does for a Node server: the
   * routing map, each site's renderer, a site's public config, all on the api at `apiBase`.
   */
  static warmUp(apiBase: string): IStorefrontWarmUp {
    const base = apiBase.replace(/\/+$/, '');
    return {
      routingUrl: `${base}${ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_ROUTING)}`,
      renderersUrl: `${base}${ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_SITE_RENDERERS)}`,
      siteConfigUrl: `${base}${ApiPathUtils.versioned(SystemConstants.API_PATH.SYSTEM.FRONTEND)}`,
      headers: InternalServiceAuth.requestHeaders(),
      siteTimeoutMs: FrontendWarmup.SITE_TIMEOUT_MS,
      budgetMs: FrontendWarmup.TOTAL_BUDGET_MS,
      apiWaitMs: FrontendWarmup.API_WAIT_MS,
    };
  }

  /**
   * Where the front asks the api for a page's plan, and the headers that authenticate it: the api's internal address
   * (`apiBase`) and its document-plan route, with the internal secret. Null — plans come from the storefront alone —
   * when `STOREFRONT_PLAN_SOURCE` is `storefront`, or there is no api address or no secret to ask with.
   */
  static planApi(apiBase: string, source: string | undefined = process.env.STOREFRONT_PLAN_SOURCE): IStorefrontPlanApi | null {
    if (String(source || '').trim().toLowerCase() === StorefrontFrontProcess.STOREFRONT_PLANS) return null;
    if (!apiBase || !InternalServiceAuth.isConfigured()) return null;
    return { url: `${apiBase.replace(/\/+$/, '')}${ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_DOCUMENT_PLAN)}`, headers: InternalServiceAuth.requestHeaders() };
  }

}
