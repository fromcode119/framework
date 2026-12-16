import { SiteVisibilityVerdict } from '../plan/document/site-visibility-verdict';
import { PublicRouteProxy } from './public-route-proxy';

/**
 * `/robots.txt`: the platform's answer about the site first, then the file a plugin declares in `ui.publicRoutes`.
 *
 * A site that is not published says so BEFORE any plugin is consulted. Whether crawlers are welcome is the platform's
 * answer about the site, not a plugin's answer about content, and the plugin that serves this file may not even be
 * active — which is exactly how this file used to be `Allow: /` for an unpublished site.
 */
export class RobotsFile {
  static async response(): Promise<Response> {
    if (!(await SiteVisibilityVerdict.indexableOrUntenanted())) return RobotsFile.text('User-agent: *\nDisallow: /\n');
    const upstream = await PublicRouteProxy.getResponse('robots.txt');
    if (upstream.ok) return upstream;
    // No plugin serves this file, or the one that does is unreachable, and this deployment has no site to ask about,
    // so nothing here knows what the operator wanted.
    //
    // This stays PERMISSIVE, deliberately. RFC 9309 §2.3.1.4 makes an unreachable robots.txt a complete disallow and
    // that is the better default, but flipping it here would de-index every existing single-site storefront the moment
    // it upgraded — a live site going dark in search because a plugin was inactive. That is a decision for an operator,
    // not for an upgrade. The visibility branch above already covers every site — and every single-site deployment —
    // that has said it is not ready.
    //
    // `no-store` regardless: this answer is a symptom, and caching it for an hour outlives the fix.
    return RobotsFile.text('User-agent: *\nAllow: /\n');
  }

  /** One place that builds the answer, so the headers cannot drift between the branches. */
  private static text(body: string): Response {
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
}
