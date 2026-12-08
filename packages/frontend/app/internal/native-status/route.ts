import { ApplicationUrlUtils, InternalServiceAuth } from '@fromcode119/core/client';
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
    if (!InternalServiceAuth.authorize(request.headers.get(InternalServiceAuth.HEADER))) {
      return Response.json({ app: ApplicationUrlUtils.FRONTEND_APP, reason: 'Not authorized.' }, { status: 403 });
    }
    const siteId = new URL(request.url).searchParams.get('site') ?? '';
    return Response.json({
      app: ApplicationUrlUtils.FRONTEND_APP,
      processStartedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      site: ProgramNativeStatus.forSite(siteId),
    });
  }
}
