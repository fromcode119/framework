import { DirectNotFoundSignal } from '@/direct/direct-not-found-signal';
import { DirectRedirectSignal } from '@/direct/direct-redirect-signal';
import { DirectPlanRequest } from '@/direct/direct-plan-request';
import { DirectRequestContext } from '@/direct/direct-request-context';
import { DirectLocation } from '@/direct/direct-location';
import { DirectTrailingSlash } from '@/direct/direct-trailing-slash';
import { DirectStaticFiles } from '@/direct/direct-static-files';
import { NextRequest } from '@/direct/shims/next-request';
import { NextResponse } from '@/direct/shims/next-response';
import { FrontendProxyRoute } from '@/proxy-route';
import { StorefrontHeaderRules } from '../../../config/storefront-header-rules';
import { FrontendApiProxyRoute } from '@/app/api/[...path]/route';
import { StorefrontDocumentRoute } from '@/app/fc-document/[[...path]]/route';
import { PublicFileRoute } from '@/app/fc-public-route/[...file]/route';
import { WellKnownFileRoute } from '@/app/.well-known/[file]/route';
import { RobotsRoute } from '@/app/robots.txt/route';
import { SitemapRoute } from '@/app/sitemap.xml/route';
import { FaviconRoute } from '@/app/favicon.ico/route';
import { AppleTouchIconRoute } from '@/app/apple-touch-icon.png/route';
import { InternalRestartRoute } from '@/app/internal/restart/route';
import { InternalNativeStatusRoute } from '@/app/internal/native-status/route';
import { InternalSsrStatusRoute } from '@/app/internal/ssr-status/route';

/**
 * What Next does between the socket and the storefront's own code, for the routes the storefront has:
 * the proxy (middleware) first, then files under `public/`, then the route the path names, then the
 * header rules every answer carries. The code behind each route is the same code Next runs.
 */
export class DirectRouter {
  /** The file requests a plugin may declare (`llms.txt`, a feed, a catalogue), at any folder depth. */
  private static readonly MACHINE_FILE = /^\/(?:.+\/)?[^/]+\.(?:txt|xml|json|csv|tsv|rss|atom|ics|webmanifest|yaml|yml)$/;
  private static readonly PROXY_PATHS = new RegExp(`^${FrontendProxyRoute.config.matcher[0]}$`);

  /**
   * `answersPlans` is true only for the internal listener (`DirectFrontend`'s plan socket). A router that does not
   * answer plans treats `x-fc-document-plan` like any other header, so a visitor sending it gets the page.
   */
  constructor(private readonly files: DirectStaticFiles, private readonly answersPlans: boolean = false) {}

  async handle(request: NextRequest): Promise<Response> {
    const slashless = DirectTrailingSlash.redirect(request);
    if (slashless) return slashless;
    return DirectRequestContext.run(request, async () => {
      const pathname = request.nextUrl.pathname;
      const carried = new Headers();
      let answer: Response;
      try {
        answer = await this.answer(request, pathname, carried);
      } catch (error) {
        answer = DirectRouter.failure(error);
      }
      return DirectRouter.withHeaders(answer, pathname, carried, DirectRouter.proxyAnswers.has(answer));
    });
  }

  /** The answers the proxy gave itself: the header rules fill in what they left unset and replace nothing. */
  private static readonly proxyAnswers = new WeakSet<Response>();

  private static answeredByProxy(answer: Response, request: NextRequest): Response {
    const location = answer.headers.get('location');
    let sent = answer;
    if (location) {
      const target = DirectLocation.relative(location, request.nextUrl);
      // Next writes the target into the body of a redirect its proxy makes, as it does for the trailing-slash one.
      const headers = new Headers(answer.headers);
      headers.set('location', target);
      sent = new Response(new TextEncoder().encode(target), { status: answer.status, headers });
    }
    DirectRouter.proxyAnswers.add(sent);
    return sent;
  }

  private async answer(request: NextRequest, pathname: string, carried: Headers): Promise<Response> {
    let target = pathname;
    if (DirectRouter.PROXY_PATHS.test(pathname)) {
      const proxied = (await FrontendProxyRoute.proxy(request as unknown as Parameters<typeof FrontendProxyRoute.proxy>[0])) as NextResponse;
      const action = proxied.action ?? 'respond';
      // Next's proxy answers (a redirect, the holding page) keep the headers they set themselves (the holding page is
      // `no-store`), and a redirect to this very site is written relative, as Next writes it.
      if (action === 'respond') return DirectRouter.answeredByProxy(proxied, request);
      for (const [name, value] of proxied.headers) carried.set(name, value);
      if (action === 'rewrite' && proxied.rewriteTarget) target = proxied.rewriteTarget.pathname;
    }
    const file = this.files.serve(pathname, request);
    if (file) return file;
    return this.route(request, target);
  }

  private async route(request: NextRequest, target: string): Promise<Response> {
    const method = request.method.toUpperCase();
    const read = method === 'GET' || method === 'HEAD';
    if (target === '/api' || target.startsWith('/api/')) return DirectRouter.apiProxy(request, method);
    if (target === '/internal/restart') return method === 'POST' ? InternalRestartRoute.POST(request) : DirectRouter.methodNotAllowed();
    if (target === '/internal/native-status' && read) return InternalNativeStatusRoute.GET(request);
    if (target === '/internal/ssr-status' && read) return InternalSsrStatusRoute.GET(request);
    if (read && target === '/robots.txt') return RobotsRoute.GET();
    if (read && target === '/sitemap.xml') return SitemapRoute.GET();
    if (read && target === '/favicon.ico') return FaviconRoute.GET();
    if (read && target === '/apple-touch-icon.png') return AppleTouchIconRoute.GET();
    if (read && /^\/\.well-known\/[^/]+$/.test(target)) {
      return WellKnownFileRoute.GET(request, { params: Promise.resolve({ file: decodeURIComponent(target.slice('/.well-known/'.length)) }) });
    }
    if (read && (target === '/fc-document' || target.startsWith('/fc-document/'))) {
      const path = target.split('/').slice(2).filter(Boolean).map((part) => decodeURIComponent(part));
      const context = { params: Promise.resolve({ path: path.length ? path : undefined }) };
      // The native front asks for the plan as data (`x-fc-document-plan: 1`) over the internal socket, instead of the finished document: same proxy rules, same resolution.
      const asked = DirectPlanRequest.kind(request.headers, this.answersPlans);
      if (asked === DirectPlanRequest.PLAN) return StorefrontDocumentRoute.PLAN(request as unknown as Parameters<typeof StorefrontDocumentRoute.PLAN>[0], context);
      if (asked === DirectPlanRequest.KEY) return StorefrontDocumentRoute.CACHE_KEY(request as unknown as Parameters<typeof StorefrontDocumentRoute.CACHE_KEY>[0], context);
      return StorefrontDocumentRoute.GET(request as unknown as Parameters<typeof StorefrontDocumentRoute.GET>[0], context);
    }
    if (read && DirectRouter.MACHINE_FILE.test(target)) {
      const file = target.split('/').filter(Boolean).map((part) => decodeURIComponent(part));
      return PublicFileRoute.GET(request, { params: Promise.resolve({ file }) });
    }
    return DirectRouter.notFoundAnswer();
  }

  private static apiProxy(request: NextRequest, method: string): Promise<Response> {
    const handlers: Record<string, (request: Request) => Promise<Response>> = {
      GET: FrontendApiProxyRoute.GET, HEAD: FrontendApiProxyRoute.HEAD, POST: FrontendApiProxyRoute.POST,
      PUT: FrontendApiProxyRoute.PUT, PATCH: FrontendApiProxyRoute.PATCH, DELETE: FrontendApiProxyRoute.DELETE,
    };
    const handler = handlers[method];
    return handler ? handler(request) : Promise.resolve(DirectRouter.methodNotAllowed());
  }

  private static failure(error: unknown): Response {
    if (error instanceof DirectRedirectSignal) return new Response(null, { status: error.status, headers: { location: error.target } });
    if (error instanceof DirectNotFoundSignal) return DirectRouter.notFoundAnswer();
    console.error('[direct-frontend] request failed', error);
    return new Response('Internal Server Error', { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }

  private static notFoundAnswer(): Response {
    return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }

  private static methodNotAllowed(): Response {
    return new Response(null, { status: 405 });
  }

  /**
   * The answer with the rules' headers over its own (Next applies them last, which is how `private, no-cache`
   * replaces a route's own `no-store`), and whatever the proxy asked to carry on top of both.
   */
  private static withHeaders(answer: Response, pathname: string, carried: Headers, ownWins = false): Response {
    const headers = new Headers(answer.headers);
    for (const rule of StorefrontHeaderRules.forPath(pathname)) if (!ownWins || !headers.has(rule.key)) headers.set(rule.key, rule.value);
    for (const [name, value] of carried) headers.set(name, value);
    return new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers });
  }
}
