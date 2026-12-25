import { CookieConstants } from '@fromcode119/core/client';
import { DocumentNotFound } from '../document-not-found';
import { DocumentRedirect } from '../document-redirect';
import { ProxyAction } from '../enums/proxy-action.enum';
import { IDocumentAssets } from '../interfaces/document-assets.interface';
import { IDocumentCopy } from '../interfaces/document-copy.interface';
import { IDocumentKey } from '../interfaces/document-key.interface';
import { IDocumentOutcome } from '../interfaces/document-outcome.interface';
import { IPlannedDocument } from '../interfaces/planned-document.interface';
import { IVisitorAnswer } from '../interfaces/visitor-answer.interface';
import { StorefrontDocumentProxyRules } from '../proxy/storefront-document-proxy-rules';
import { RequestScope } from '../request-scope';
import { FrontendConfigCache } from '../resolution/frontend-config-cache';
import { ServerApiHost } from '../server-api/server-api-host';
import { DocumentCacheKey } from './document-cache-key';
import { DocumentFormat } from './document-format';
import { DocumentRenderTiming } from './document/document-render-timing';
import { DocumentPlanAnswer } from './document-plan-answer';
import { DocumentResponseHeaders } from './document-response-headers';
import { DocumentRoute } from './document-route';
import { ForwardedVisitor } from './forwarded-visitor';
import { SiteVisibilityVerdict } from './document/site-visibility-verdict';
import { StorefrontDocumentRequest } from './storefront-document-request';
import { StorefrontDocumentRouting } from './storefront-document-routing';
import { StorefrontOwnFiles } from './storefront-own-files';
import { AccountPagePrefetcher } from './theme/account-page-prefetcher';
import { VisitorAnswer } from './visitor-answer';

/**
 * A storefront page's plan, decided wherever the api is reachable through `ServerApiHost`: the proxy rules, the route,
 * then the plan and the headers the document leaves with — the same steps, in the same order, the storefront takes
 * for its own plan.
 *
 * A document is planned (`document`). A redirect, a 400, the holding page or a miss is answered as the storefront's
 * own server answers it (`answer`, `VisitorAnswer`), so the front sends it without asking the storefront; so is a root
 * file the storefront answers itself (`StorefrontOwnFiles`), and an address the storefront has no route for, as its
 * not-found page. Null only for the site's api and a trailing slash, which are no page here: the caller declines them.
 *
 * The plan carries none of the storefront build's assets (`IDocumentAssets`): they are the front's own (#1959),
 * laid over the plan there, and a front without them does not draw a plan that lacks them.
 */
export class StorefrontDocumentPlanning {
  /** What the storefront's document cache says it did with an answer (`StorefrontDocumentCache.STATUS_HEADER`). */
  static readonly CACHE_STATUS_HEADER = 'x-fc-document-cache';

  /** The first segment of the document route's own address. */
  private static readonly DOCUMENT_SEGMENT = StorefrontDocumentProxyRules.DOCUMENT_PREFIX.slice(1);

  /** The plan fields that come from the storefront's build, never from here. */
  static readonly BUILD_FIELDS = ['runtimeScriptPath', 'layoutInlineCss', 'layoutCssPath', 'inlineScripts', 'bannerCss'] as const;

  /** Render request fields the plan carries too, and the plan's name for each: sent once, in the plan. */
  static readonly PLAN_COPIES = [['serverTranslations', 'translations'], ['config', 'frontend']] as const;

  /** What stands in for the build's assets while the plan is gathered; the fields are taken out of the plan after. */
  private static readonly NO_BUILD: IDocumentAssets = {
    runtimeScriptPath: () => '',
    layoutInlineCss: () => '',
    layoutCssPath: () => '',
    inlineScripts: () => ({ colorScheme: '', session: '', earlyInteraction: '', runtimeBoot: '' }),
    bannerCss: () => '',
  };

  static async plan(visitor: ForwardedVisitor, copy: IDocumentCopy): Promise<IDocumentOutcome<IPlannedDocument> | null> {
    return (await StorefrontDocumentPlanning.ownFile(visitor)) ?? StorefrontDocumentPlanning.decided(visitor, copy);
  }

  /**
   * The proxy rules' verdict, then the plan of the document they rewrote to. What a page waits for whatever the verdict
   * is asked for beside it, not after: the site's settings and headers, and a signed-in visitor's own records. The
   * verdict still decides first: for a site the visitor may not read, the api refuses its records and nothing of the
   * rest is read.
   */
  private static decided(visitor: ForwardedVisitor, copy: IDocumentCopy, opened?: (headers: Record<string, string>) => void): Promise<IDocumentOutcome<IPlannedDocument> | null> {
    return RequestScope.run(async () => {
      void AccountPagePrefetcher.foresee(visitor.url.pathname, visitor.url.search).catch(() => undefined);
      void StorefrontDocumentPlanning.headers(visitor, null).catch(() => undefined);
      const document = await StorefrontDocumentPlanning.document(visitor);
      if (!document) return null;
      if (document.answer) return { answer: document.answer };
      return StorefrontDocumentPlanning.planned(visitor, document, copy, opened);
    }, { shareKey: StorefrontDocumentPlanning.shareKey(visitor), siteKey: StorefrontDocumentPlanning.siteKey(visitor), context: visitor.context() });
  }

  /** The plan of a document the proxy rules rewrote to (`document`), in the request's scope. */
  private static async planned(visitor: ForwardedVisitor, document: { request: StorefrontDocumentRequest; policy: string | null; unrouted?: boolean }, copy: IDocumentCopy, opened?: (headers: Record<string, string>) => void): Promise<IDocumentOutcome<IPlannedDocument>> {
    const { request, policy } = document;
    const carried: Record<string, string> = policy ? { 'content-security-policy': policy } : {};
    const timing = new DocumentRenderTiming();
    try {
      const route = document.unrouted ? await StorefrontDocumentRouting.notFound(request, timing) : await StorefrontDocumentRouting.decide(request, copy, timing);
      if (route.isHolding) return { answer: await StorefrontDocumentPlanning.holding(visitor, policy) };
      if (opened) void StorefrontDocumentPlanning.tellOpened(visitor, policy, route, opened).catch(() => undefined);
      const answer = await DocumentPlanAnswer.of(route, timing, StorefrontDocumentPlanning.NO_BUILD);
      const plan = { ...answer.plan } as Record<string, unknown>;
      for (const field of StorefrontDocumentPlanning.BUILD_FIELDS) delete plan[field];
      const render = answer.render ? { ...answer.render, request: StorefrontDocumentPlanning.withoutPlanCopies(answer.render.request, plan) } : null;
      return { document: { answer: { plan: plan as unknown as typeof answer.plan, render }, headers: await StorefrontDocumentPlanning.headers(visitor, policy), markdown: await DocumentFormat.markdown(visitor) } };
    } catch (error) {
      // As the storefront's route answers them: the signal escapes the document, so only the proxy's policy is carried.
      if (error instanceof DocumentRedirect) return { answer: VisitorAnswer.redirect(error.location, error.permanent, carried) };
      if (error instanceof DocumentNotFound) return { answer: await VisitorAnswer.notFound(carried) };
      throw error;
    }
  }

  /**
   * The address is decided: it is a page this visitor may read, answered 200, and nothing sends them elsewhere any more.
   * Whoever waits for the plan may begin the answer with these headers. Not said for any other status, nor for a page
   * that leaves as Markdown.
   */
  private static async tellOpened(visitor: ForwardedVisitor, policy: string | null, route: DocumentRoute, opened: (headers: Record<string, string>) => void): Promise<void> {
    if ((route.document.status ?? 200) !== 200 || await DocumentFormat.markdown(visitor)) return;
    opened(await StorefrontDocumentPlanning.headers(visitor, policy));
  }

  /**
   * What a cache hit takes, which is cheap: the key the document is kept under (null when this request may not be
   * served from a cache) and the headers it leaves with. What the proxy rules answer themselves comes back as that
   * answer; null where `plan` declines. An address that resolves to no document is only found out by `plan`, and a
   * document that is no 200 or 404 is never kept.
   */
  static async key(visitor: ForwardedVisitor): Promise<IDocumentOutcome<IDocumentKey> | null> {
    const file = await StorefrontDocumentPlanning.ownFile(visitor);
    if (file) return file;
    const document = await StorefrontDocumentPlanning.document(visitor);
    if (!document) return null;
    if (document.answer) return { answer: document.answer };
    return StorefrontDocumentPlanning.keyed(visitor, document);
  }

  /**
   * As `key`, except that a request no cache may serve is planned in the same call: the caller would only ask for its
   * plan next, and asking again repeats the proxy rules and a round trip for nothing. `opened` is told the headers of
   * such a page while its plan is still being gathered (`tellOpened`).
   */
  static async keyOrPlan(visitor: ForwardedVisitor, copy: IDocumentCopy, opened?: (headers: Record<string, string>) => void): Promise<IDocumentOutcome<IDocumentKey | IPlannedDocument> | null> {
    const file = await StorefrontDocumentPlanning.ownFile(visitor);
    if (file) return file;
    if (!DocumentCacheKey.cacheable('GET', visitor.cookieNames(), visitor.url.searchParams)) return StorefrontDocumentPlanning.decided(visitor, copy, opened);
    const document = await StorefrontDocumentPlanning.document(visitor);
    if (!document) return null;
    if (document.answer) return { answer: document.answer };
    return StorefrontDocumentPlanning.keyed(visitor, document);
  }

  private static async keyed(visitor: ForwardedVisitor, document: { request: StorefrontDocumentRequest; policy: string | null; unrouted?: boolean }): Promise<IDocumentOutcome<IDocumentKey>> {
    return RequestScope.run(async (): Promise<IDocumentOutcome<IDocumentKey>> => {
      const cacheKey = DocumentCacheKey.cacheable('GET', visitor.cookieNames(), visitor.url.searchParams)
        ? DocumentCacheKey.key({
          origin: document.request.origin,
          pathname: document.request.pathname,
          searchParams: visitor.url.searchParams,
          locale: visitor.cookie(CookieConstants.LOCALE) ?? '',
          encoding: DocumentCacheKey.encoding(visitor.header('accept-encoding')),
          frontend: await FrontendConfigCache.read(),
        })
        : null;
      return { document: { cacheKey, headers: await StorefrontDocumentPlanning.headers(visitor, document.policy), markdown: await DocumentFormat.markdown(visitor) } };
    }, { shareKey: StorefrontDocumentPlanning.shareKey(visitor), context: visitor.context() });
  }

  /**
   * The render request without the parts the plan already carries as the very same objects: the site's dictionary
   * (`translations`) and frontend configuration (`frontend`), about half of the answer. The front puts them back from
   * the plan (`PLAN_COPIES`); a part that is not the plan's own object stays where it is.
   */
  private static withoutPlanCopies<T extends object>(request: T, plan: Record<string, unknown>): T {
    const rest = { ...request } as Record<string, unknown>;
    for (const [field, planField] of StorefrontDocumentPlanning.PLAN_COPIES) {
      if (rest[field] !== undefined && rest[field] === plan[planField]) delete rest[field];
    }
    return rest as T;
  }

  /**
   * What the plan may share with other requests, as the storefront's document route decides it: a request with nothing
   * personal on it shares the site-wide payloads kept at the site's current revision (`SiteRevisionMemo`), keyed by its
   * origin; any other request reads them for itself. Without it every planned page fetched the site's dictionary, menus
   * and head data again, in process, and a page drawn by the front took about twice as long as the same page from Next.
   */
  private static shareKey(visitor: ForwardedVisitor): string {
    if (!DocumentCacheKey.impersonal('GET', visitor.cookieNames())) return '';
    return StorefrontDocumentRequest.originOf(visitor.headers(), visitor.url).toLowerCase();
  }

  /**
   * The origin whose site-wide payloads this request may share, a signed-in visitor's too: they are asked for as nobody.
   * Not on a preview, which reads a site nobody else may.
   */
  private static siteKey(visitor: ForwardedVisitor): string {
    if (visitor.cookieNames().includes(CookieConstants.SITE_PREVIEW)) return '';
    return StorefrontDocumentRequest.originOf(visitor.headers(), visitor.url).toLowerCase();
  }

  /**
   * A root file the storefront answers itself (`StorefrontOwnFiles`: robots, sitemap, a well-known or machine file, the
   * site icons), answered as it answers it; null for any other address. The proxy rules come first: a path they run for
   * (`/.well-known/change-password`, which names no file type) is a document, as it is in the storefront.
   */
  /** `passedOn`: the proxy rules ran and passed the address on, so the storefront's own file routes answer it next. */
  private static async ownFile(visitor: ForwardedVisitor, passedOn = false): Promise<{ answer: IVisitorAnswer } | null> {
    if ((!passedOn && StorefrontDocumentProxyRules.runsFor(visitor.url.pathname)) || !StorefrontOwnFiles.owns(visitor.url.pathname)) return null;
    const answer = await RequestScope.run(() => StorefrontOwnFiles.answer(visitor.url.pathname), { shareKey: StorefrontDocumentPlanning.shareKey(visitor), context: visitor.context() });
    return answer ? { answer } : null;
  }

  /**
   * The proxy rules' verdict on the address: the document request it rewrites to, or the answer the rules gave
   * themselves. An address the rules do not run for is the storefront's own route's (`unrouted`): the document route
   * itself (`/fc-document/<path>`, drawn without the rules, as the route draws it), else its not-found page (a file
   * name nothing serves, its build's prefix, an internal address it has no route for). Null for the site's api and a
   * trailing slash, which are never a page here.
   */
  private static async document(visitor: ForwardedVisitor): Promise<{ request: StorefrontDocumentRequest; policy: string | null; unrouted?: boolean; answer?: undefined } | { answer: IVisitorAnswer } | null> {
    const pathname = visitor.url.pathname;
    // The storefront answers a trailing slash with a permanent redirect to the address without it, before any plan.
    if (pathname.length > 1 && pathname.endsWith('/')) return null;
    if (pathname === '/api' || pathname.startsWith('/api/')) return null;
    const origin = StorefrontDocumentRequest.originOf(visitor.headers(), visitor.url);
    if (!StorefrontDocumentProxyRules.runsFor(pathname)) return StorefrontDocumentPlanning.unrouted(visitor, origin);
    const decision = await StorefrontDocumentProxyRules.decide(visitor.proxyRequest(), ServerApiHost.transport());
    if (decision.action === ProxyAction.RESPOND && decision.response) return { answer: await VisitorAnswer.of(decision.response, true) };
    if (decision.action === ProxyAction.REDIRECT) return { answer: VisitorAnswer.proxyRedirect(decision.path, visitor.url) };
    if (decision.action !== ProxyAction.REWRITE) return (await StorefrontDocumentPlanning.ownFile(visitor, true)) ?? StorefrontDocumentPlanning.unrouted(visitor, origin);
    const segments = decision.path.split('/').slice(2).filter(Boolean).map((part) => decodeURIComponent(part));
    return { request: StorefrontDocumentRequest.from(segments, visitor.url, '', origin, true), policy: decision.policy };
  }

  /** An address no proxy rule rewrote: the document route's own address, or the not-found page at it. */
  private static unrouted(visitor: ForwardedVisitor, origin: string): { request: StorefrontDocumentRequest; policy: null; unrouted?: boolean } {
    const pathname = visitor.url.pathname;
    const segments = pathname.split('/').filter(Boolean);
    try {
      const decoded = segments.map((part) => decodeURIComponent(part));
      if (segments[0] === StorefrontDocumentPlanning.DOCUMENT_SEGMENT) return { request: StorefrontDocumentRequest.from(decoded.slice(1), visitor.url, '', origin, true), policy: null };
      return { request: StorefrontDocumentRequest.from(decoded, visitor.url, '', origin, true), policy: null, unrouted: true };
    } catch {
      return { request: StorefrontDocumentRequest.from([], visitor.url, '', origin, true), policy: null, unrouted: true };
    }
  }

  /** The holding page as the document route answers it: never from a cache, with the site's headers and the proxy's policy. */
  private static async holding(visitor: ForwardedVisitor, policy: string | null): Promise<IVisitorAnswer> {
    const page = DocumentResponseHeaders.apply(await SiteVisibilityVerdict.holdingResponse(), await StorefrontDocumentPlanning.headers(visitor, policy));
    return VisitorAnswer.of(page, false, { [StorefrontDocumentPlanning.CACHE_STATUS_HEADER]: 'bypass' });
  }

  /** Asked for once in a request, whoever asks first. */
  private static readonly siteHeaders = RequestScope.memo((host: string) => DocumentResponseHeaders.forSite(host));

  /** The site's security headers and the Content-Security-Policy the proxy verdict carries. */
  private static async headers(visitor: ForwardedVisitor, policy: string | null): Promise<Record<string, string>> {
    const headers = { ...await StorefrontDocumentPlanning.siteHeaders(visitor.header('x-forwarded-host') || visitor.header('host')) };
    if (policy) headers['content-security-policy'] = policy;
    return headers;
  }
}
