import '@/lib/server-api/server-api';
import { ApplicationUrlUtils } from '@fromcode119/core/client';
import { InternalServiceGate } from '@fromcode119/core/security/internal-service-gate';
import { ProgramNativeStatus } from '@/lib/ssr/program/program-native-status';

/**
 * What this process found when it drew one site's pages with the native renderer (lyite.js): whether the
 * site's program has parts it cannot run, which keeps the site on Node, and how its pages compared with
 * Node's. Settings → General → Server rendering shows it beside the Renderer setting.
 *
 * Same contract as the ssr-status route: called by the api, never by a browser, with the shared internal
 * secret. The api names the site the operator is standing in; the answer is about that site alone. It is
 * kept in memory, so it says since when.
 */
export class InternalNativeStatusRoute {
  static async GET(request: Request): Promise<Response> {
    const refusal = InternalServiceGate.refusal(request, ApplicationUrlUtils.FRONTEND_APP);
    if (refusal) return refusal;
    const siteId = new URL(request.url).searchParams.get('site') ?? '';
    return Response.json({
      app: ApplicationUrlUtils.FRONTEND_APP,
      processStartedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      site: ProgramNativeStatus.forSite(siteId),
    });
  }
}
