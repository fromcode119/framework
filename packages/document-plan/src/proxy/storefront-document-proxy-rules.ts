import { CookieConstants } from '@fromcode119/core/client';
import { IApiTransport } from '../interfaces/api-transport.interface';
import { IProxyRequest } from '../interfaces/proxy-request.interface';
import { CircleSignInRedirect } from './circle-sign-in-redirect';
import { ProxyDecision } from './proxy-decision';
import { SiteVisibilityProxyGuard } from './site-visibility-proxy-guard';
import { HoldingPage } from '../plan/holding-page';

/**
 * Routes content requests to the islands document. Theme-agnostic by construction: the path says
 * WHAT, nothing names a theme or a plugin. The rules decide; the host carries the decision out
 * (`ProxyDecision`), so the same rules run in front of every storefront server.
 *
 * It used to be a rollout flag (`STOREFRONT_DOCUMENT_ISLANDS`) that defaulted OFF, so local
 * development ran the islands document and production ran the App Router document: two render paths,
 * and the one visitors got was the slower one — a 405 KB React payload and a full hydration on every
 * page. Islands is now the only path for content documents; the flag is gone.
 *
 * Rewrites `/` and every other page path, the pages a link in an email opens included (`/unsubscribe`,
 * `/verify-email-change`, `/files/<token>`: framework pages of the document, `FrameworkSitePage`).
 * Everything that is not a document — api proxy, framework internals, the runtime assets, the internal
 * endpoints, files by extension — is excluded by the host before this runs. Only GET/HEAD navigations are
 * documents.
 */
export class StorefrontDocumentProxyRules {
  static readonly DOCUMENT_PREFIX = '/fc-document';

  /**
   * The paths a host runs these rules for at all: everything that may be a document. The storefront's Next proxy
   * must state its matcher as a literal (`FrontendProxyRoute.config`), so it keeps its own copy, pinned to this one
   * by a test; any other host asks `runsFor`.
   */
  static readonly PROXIED_PATHS = '/((?!api|_next|fc-runtime|fc-document|internal|favicon.ico|apple-touch-icon.png|robots.txt|sitemap.xml|.*\\.(?:js|mjs|css|json|map|png|jpg|jpeg|gif|svg|webp|avif|ico|woff|woff2|ttf|otf|webmanifest|xml|txt|pdf|mp4|webm)).*)';

  private static readonly PROXIED = new RegExp(`^${StorefrontDocumentProxyRules.PROXIED_PATHS}$`);

  static runsFor(pathname: string): boolean {
    return StorefrontDocumentProxyRules.PROXIED.test(pathname);
  }

  /** Root segments that are no page of the document: the document route itself and the server's own addresses. */
  private static readonly OWN_PAGE_SEGMENTS = new Set(['fc-document', 'internal', 'api', '_next']);

  /**
   * `api` is how this host reaches the api for the two questions asked here (is the site readable, has a circle
   * session ended): over HTTP from the storefront, through the api's own application from inside the api.
   */
  static async decide(request: IProxyRequest, api: IApiTransport): Promise<ProxyDecision> {
    if (request.method !== 'GET' && request.method !== 'HEAD') return ProxyDecision.next();
    const pathname = request.pathname;
    if (!StorefrontDocumentProxyRules.isDocumentPath(pathname)) return ProxyDecision.next();
    // A path whose percent-encoding does not decode (`/%%GDPRPOLICYURL%%`, a template placeholder an old
    // site left in its links) is not a page: the document route throws decoding it and the visitor got a 500.
    if (!StorefrontDocumentProxyRules.decodes(pathname)) {
      return ProxyDecision.respond(new Response('Bad Request', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
    }

    // A site that is not published answers here, before any page runs: the only point every document
    // entry passes through, and the only one that can answer 503 rather than render something.
    const host = request.header('x-forwarded-host') || request.header('host');
    // WHO is asking, not just where. A site's own people hold a preview cookie for this host; the
    // guard forwards it and lets the api decide. Read by name — nothing here interprets its value.
    const preview = request.cookie(CookieConstants.SITE_PREVIEW) || '';
    const verdict = await SiteVisibilityProxyGuard.verdict(host, api, preview);
    if (!verdict.readable) return ProxyDecision.respond(HoldingPage.response(verdict.holdingMessage, verdict.holdingPage, verdict.contentSecurityPolicy));
    // A site sharing its circle's sign-in may first ask who this is (see CircleSignInRedirect).
    const circle = await CircleSignInRedirect.target(request, verdict, host, api);
    if (circle) return ProxyDecision.redirect(circle);
    return ProxyDecision.rewrite(`${StorefrontDocumentProxyRules.DOCUMENT_PREFIX}${pathname === '/' ? '' : pathname}`, verdict.contentSecurityPolicy);
  }

  static isDocumentPath(pathname: string): boolean {
    if (StorefrontDocumentProxyRules.OWN_PAGE_SEGMENTS.has(StorefrontDocumentProxyRules.firstSegment(pathname))) return false;
    return !/\.[a-z0-9]{2,5}$/i.test(pathname);
  }

  private static decodes(pathname: string): boolean {
    try {
      decodeURIComponent(pathname);
      return true;
    } catch {
      return false;
    }
  }

  private static firstSegment(pathname: string): string {
    return (String(pathname || '').split('/').filter(Boolean)[0] || '').toLowerCase();
  }
}
