import { NextResponse } from 'next/server';
import { SiteRevisionMemo, DocumentRenderTiming, ThemeRenderInputs, ThemeRenderPlan, DocumentPlanGatherer, DocumentRoute, HoldingPage, StorefrontDocumentRouting } from '@fromcode119/document-plan';
import { FrontendCopy } from '@/lib/i18n/frontend-copy';
import { DocumentCompression } from '@/lib/document/document-compression';
import { StorefrontDocumentPlan } from '@/lib/document/storefront-document-plan';
import { StorefrontDocumentAssets } from '@/lib/document/storefront-document-assets';
import { StorefrontDocumentRequest } from '@/lib/document/storefront-document-request';
import { ThemeServerRenderer } from '@/lib/ssr/theme-server-renderer';

/**
 * The islands document for `/` and every content path: where the address leads is decided by
 * `StorefrontDocumentRouting` (shared with every host), then one static HTML response: server-rendered
 * theme + one deferred runtime script. No Next client runtime, no flight payload.
 *
 * `DocumentRedirect` / `DocumentNotFound` are thrown, never caught here; the host turns them into its
 * own answer (`NextDocumentSignals` at the route).
 */
export class StorefrontDocumentRenderer {
  static async render(request: StorefrontDocumentRequest): Promise<Response> {
    const timing = new DocumentRenderTiming();
    const route = await StorefrontDocumentRouting.decide(request, FrontendCopy, timing);
    if (route.isHolding) return HoldingPage.response();
    return StorefrontDocumentRenderer.document(route, request, timing);
  }

  private static async document(route: DocumentRoute, request: StorefrontDocumentRequest, timing: DocumentRenderTiming): Promise<Response> {
    const themeRender = route.renderRequest();
    const plan = DocumentPlanGatherer.gather(route.planRequest(), timing, StorefrontDocumentAssets.INSTANCE);
    if (request.planOnly) {
      // The plan and what the theme render needs, as data: whoever renders the document takes it from here.
      const [gathered, inputs] = await Promise.all([plan, ThemeRenderInputs.gather(themeRender, timing)]);
      const render = inputs ? ThemeRenderPlan.of(inputs) : null;
      return new Response(JSON.stringify({ plan: gathered, render }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Fc-Document-Plan': '1' } });
    }
    const [document, markup] = await Promise.all([
      plan,
      timing.measure('themeRender', ThemeServerRenderer.render({ ...themeRender, timing })),
    ]);
    const html = StorefrontDocumentPlan.assemble(document, markup, timing);
    const encoded = timing.measureSync('compress', () => DocumentCompression.encode(html, request.acceptEncoding));
    const headers = new Headers(DocumentCompression.headers(encoded.encoding));
    headers.set('Server-Timing', timing.header(SiteRevisionMemo.timingEntries()));
    return new NextResponse(encoded.body as unknown as BodyInit, { status: route.document.status || 200, headers });
  }
}
