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
import { DocumentRenderTiming } from './document/document-render-timing';
import { DocumentPlanAnswer } from './document-plan-answer';
import { DocumentResponseHeaders } from './document-response-headers';
import { ForwardedVisitor } from './forwarded-visitor';
import { HoldingPage } from './holding-page';
import { StorefrontDocumentRequest } from './storefront-document-request';
import { StorefrontDocumentRouting } from './storefront-document-routing';
import { VisitorAnswer } from './visitor-answer';

/**
 * A storefront page's plan, decided wherever the api is reachable through `ServerApiHost`: the proxy rules, the route,
 * then the plan and the headers the document leaves with — the same steps, in the same order, the storefront takes
 * for its own plan.
 *
 * A document is planned (`document`). A redirect, a 400, the holding page or a miss is answered as the storefront's
 * own server answers it (`answer`, `VisitorAnswer`), so the front sends it without asking the storefront. Null only
 * for an address that is no page at all here (a path the proxy rules do not run for, a trailing slash, a page of its
 * own): the caller declines it, and the storefront answers it as it always has.
 *
 * The plan carries none of the storefront build's assets (`IDocumentAssets`): they are the front's own (#1959),
 * laid over the plan there, and a front without them does not draw a plan that lacks them.
 */
export class StorefrontDocumentPlanning {
  /** What the storefront's document cache says it did with an answer (`StorefrontDocumentCache.STATUS_HEADER`). */
  static readonly CACHE_STATUS_HEADER = 'x-fc-document-cache';

  /** The plan fields that come from the storefront's build, never from here. */
  static readonly BUILD_FIELDS = ['runtimeScriptPath', 'layoutInlineCss', 'inlineScripts', 'bannerCss'] as const;

  /** What stands in for the build's assets while the plan is gathered; the fields are taken out of the plan after. */
  private static readonly NO_BUILD: IDocumentAssets = {
    runtimeScriptPath: () => '',
    layoutInlineCss: () => '',
    inlineScripts: () => ({ colorScheme: '', earlyInteraction: '', runtimeBoot: '' }),
    bannerCss: () => '',
  };

  static async plan(visitor: ForwardedVisitor, copy: IDocumentCopy): Promise<IDocumentOutcome<IPlannedDocument> | null> {
    const document = await StorefrontDocumentPlanning.document(visitor);
    if (!document) return null;
    if (document.answer) return { answer: document.answer };
    const { request, policy } = document;
    const carried: Record<string, string> = policy ? { 'content-security-policy': policy } : {};
    return RequestScope.run(async (): Promise<IDocumentOutcome<IPlannedDocument>> => {
      const timing = new DocumentRenderTiming();
      try {
        const route = await StorefrontDocumentRouting.decide(request, copy, timing);
        if (route.isHolding) return { answer: await StorefrontDocumentPlanning.holding(visitor, policy) };
        const answer = await DocumentPlanAnswer.of(route, timing, StorefrontDocumentPlanning.NO_BUILD);
        const plan = { ...answer.plan } as Record<string, unknown>;
        for (const field of StorefrontDocumentPlanning.BUILD_FIELDS) delete plan[field];
        return { document: { answer: { ...answer, plan: plan as unknown as typeof answer.plan }, headers: await StorefrontDocumentPlanning.headers(visitor, policy) } };
      } catch (error) {
        // As the storefront's route answers them: the signal escapes the document, so only the proxy's policy is carried.
        if (error instanceof DocumentRedirect) return { answer: VisitorAnswer.redirect(error.location, error.permanent, carried) };
        if (error instanceof DocumentNotFound) return { answer: await VisitorAnswer.notFound(carried) };
        throw error;
      }
    }, { shareKey: '', context: visitor.context() });
  }

  /**
   * What a cache hit takes, which is cheap: the key the document is kept under (null when this request may not be
   * served from a cache) and the headers it leaves with. What the proxy rules answer themselves comes back as that
   * answer; null where `plan` declines. An address that resolves to no document is only found out by `plan`, and a
   * document that is no 200 or 404 is never kept.
   */
  static async key(visitor: ForwardedVisitor): Promise<IDocumentOutcome<IDocumentKey> | null> {
    const document = await StorefrontDocumentPlanning.document(visitor);
    if (!document) return null;
    if (document.answer) return { answer: document.answer };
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
      return { document: { cacheKey, headers: await StorefrontDocumentPlanning.headers(visitor, document.policy) } };
    }, { shareKey: '', context: visitor.context() });
  }

  /**
   * The proxy rules' verdict on the address: the document request it rewrites to, or the answer the rules gave
   * themselves; null for an address that is no page here.
   */
  private static async document(visitor: ForwardedVisitor): Promise<{ request: StorefrontDocumentRequest; policy: string | null; answer?: undefined } | { answer: IVisitorAnswer } | null> {
    if (!StorefrontDocumentProxyRules.runsFor(visitor.url.pathname)) return null;
    // The storefront answers a trailing slash with a permanent redirect to the address without it, before any plan.
    if (visitor.url.pathname.length > 1 && visitor.url.pathname.endsWith('/')) return null;
    const decision = await StorefrontDocumentProxyRules.decide(visitor.proxyRequest(), ServerApiHost.transport());
    if (decision.action === ProxyAction.RESPOND && decision.response) return { answer: await VisitorAnswer.of(decision.response, true) };
    if (decision.action === ProxyAction.REDIRECT) return { answer: VisitorAnswer.proxyRedirect(decision.path, visitor.url) };
    if (decision.action !== ProxyAction.REWRITE) return null;
    const segments = decision.path.split('/').slice(2).filter(Boolean).map((part) => decodeURIComponent(part));
    const origin = StorefrontDocumentRequest.originOf(visitor.headers(), visitor.url);
    return { request: StorefrontDocumentRequest.from(segments, visitor.url, '', origin, true), policy: decision.policy };
  }

  /** The holding page as the document route answers it: never from a cache, with the site's headers and the proxy's policy. */
  private static async holding(visitor: ForwardedVisitor, policy: string | null): Promise<IVisitorAnswer> {
    const page = DocumentResponseHeaders.apply(HoldingPage.response(), await StorefrontDocumentPlanning.headers(visitor, policy));
    return VisitorAnswer.of(page, false, { [StorefrontDocumentPlanning.CACHE_STATUS_HEADER]: 'bypass' });
  }

  /** The site's security headers and the Content-Security-Policy the proxy verdict carries. */
  private static async headers(visitor: ForwardedVisitor, policy: string | null): Promise<Record<string, string>> {
    const headers = { ...await DocumentResponseHeaders.forSite(visitor.header('x-forwarded-host') || visitor.header('host')) };
    if (policy) headers['content-security-policy'] = policy;
    return headers;
  }
}
