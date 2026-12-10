import { DocumentNotFound } from '../document-not-found';
import { DocumentRedirect } from '../document-redirect';
import { ProxyAction } from '../enums/proxy-action.enum';
import { IDocumentAssets } from '../interfaces/document-assets.interface';
import { IDocumentCopy } from '../interfaces/document-copy.interface';
import { IPlannedDocument } from '../interfaces/planned-document.interface';
import { StorefrontDocumentProxyRules } from '../proxy/storefront-document-proxy-rules';
import { RequestScope } from '../request-scope';
import { ServerApiHost } from '../server-api/server-api-host';
import { DocumentRenderTiming } from './document/document-render-timing';
import { DocumentPlanAnswer } from './document-plan-answer';
import { DocumentResponseHeaders } from './document-response-headers';
import { ForwardedVisitor } from './forwarded-visitor';
import { StorefrontDocumentRequest } from './storefront-document-request';
import { StorefrontDocumentRouting } from './storefront-document-routing';

/**
 * A storefront page's plan, decided wherever the api is reachable through `ServerApiHost`: the proxy rules, the route,
 * then the plan and the headers the document leaves with — the same steps, in the same order, the storefront takes
 * for its own plan.
 *
 * Only a document is planned. A redirect, a 400, the holding page, a page of its own, a miss: null, and the caller
 * declines, so the storefront answers that address as it always has.
 *
 * The plan carries none of the storefront build's assets (`IDocumentAssets`): they are the front's own (#1959),
 * laid over the plan there, and a front without them does not draw a plan that lacks them.
 */
export class StorefrontDocumentPlanning {
  /** The plan fields that come from the storefront's build, never from here. */
  static readonly BUILD_FIELDS = ['runtimeScriptPath', 'layoutInlineCss', 'inlineScripts', 'bannerCss'] as const;

  /** What stands in for the build's assets while the plan is gathered; the fields are taken out of the plan after. */
  private static readonly NO_BUILD: IDocumentAssets = {
    runtimeScriptPath: () => '',
    layoutInlineCss: () => '',
    inlineScripts: () => ({ colorScheme: '', earlyInteraction: '', runtimeBoot: '' }),
    bannerCss: () => '',
  };

  static async plan(visitor: ForwardedVisitor, copy: IDocumentCopy): Promise<IPlannedDocument | null> {
    if (!StorefrontDocumentProxyRules.runsFor(visitor.url.pathname)) return null;
    // The storefront answers a trailing slash with a permanent redirect to the address without it, before any plan.
    if (visitor.url.pathname.length > 1 && visitor.url.pathname.endsWith('/')) return null;
    const decision = await StorefrontDocumentProxyRules.decide(visitor.proxyRequest(), ServerApiHost.transport());
    if (decision.action !== ProxyAction.REWRITE) return null;
    const segments = decision.path.split('/').slice(2).filter(Boolean).map((part) => decodeURIComponent(part));
    const origin = StorefrontDocumentRequest.originOf(visitor.headers(), visitor.url);
    const request = StorefrontDocumentRequest.from(segments, visitor.url, '', origin, true);
    return RequestScope.run(async () => {
      const timing = new DocumentRenderTiming();
      try {
        const route = await StorefrontDocumentRouting.decide(request, copy, timing);
        if (route.isHolding) return null;
        const answer = await DocumentPlanAnswer.of(route, timing, StorefrontDocumentPlanning.NO_BUILD);
        const plan = { ...answer.plan } as Record<string, unknown>;
        for (const field of StorefrontDocumentPlanning.BUILD_FIELDS) delete plan[field];
        const headers = { ...await DocumentResponseHeaders.forSite(visitor.header('x-forwarded-host') || visitor.header('host')) };
        if (decision.policy) headers['content-security-policy'] = decision.policy;
        return { answer: { ...answer, plan: plan as unknown as typeof answer.plan }, headers };
      } catch (error) {
        if (error instanceof DocumentRedirect || error instanceof DocumentNotFound) return null;
        throw error;
      }
    }, { shareKey: '', context: visitor.context() });
  }
}
