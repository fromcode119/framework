import { NextResponse, NextRequest } from 'next/server';
import { ProxyAction, ProxyDecision, StorefrontDocumentProxyRules } from '@fromcode119/document-plan';
import { NextProxyRequest } from '@/lib/document/next-proxy-request';

/**
 * The storefront's proxy as Next runs it: the rules (`StorefrontDocumentProxyRules`, in
 * `@fromcode119/document-plan`) decide, and this carries the decision out with Next's own responses —
 * a rewrite to the document route, a redirect on the visitor's host, the holding page.
 */
export class StorefrontDocumentProxy {
  static async handle(request: NextRequest): Promise<NextResponse | Response> {
    const decision = await StorefrontDocumentProxyRules.decide(new NextProxyRequest(request));
    if (decision.action === ProxyAction.RESPOND) return decision.response as Response;
    if (decision.action === ProxyAction.REDIRECT) return StorefrontDocumentProxy.redirectOnSite(request, decision.path);
    if (decision.action === ProxyAction.REWRITE) {
      const target = request.nextUrl.clone();
      target.pathname = decision.path;
      return StorefrontDocumentProxy.withPolicy(NextResponse.rewrite(target), decision);
    }
    return StorefrontDocumentProxy.withPolicy(NextResponse.next(), decision);
  }

  /** A temporary redirect to a path of the host the visitor is on, never stored. */
  private static redirectOnSite(request: NextRequest, path: string): NextResponse {
    const target = request.nextUrl.clone();
    const wanted = new URL(path, target);
    target.pathname = wanted.pathname;
    target.search = wanted.search;
    return NextResponse.redirect(target, { status: 307, headers: { 'Cache-Control': 'no-store' } });
  }

  /** A site whose theme the site uploaded limits where its pages load from and send to. */
  private static withPolicy(response: NextResponse, decision: ProxyDecision): NextResponse {
    if (decision.policy) response.headers.set('Content-Security-Policy', decision.policy);
    return response;
  }
}
