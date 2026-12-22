import { NextResponse } from 'next/server';
import { SiteRevisionMemo, DocumentRenderTiming, DocumentPlanAnswer, DocumentPlanGatherer, DocumentRoute, HoldingPage, SiteVisibilityVerdict, StorefrontDocumentRequest, StorefrontDocumentRouting } from '@fromcode119/document-plan';
import { FrontendCopy } from '@/lib/i18n/frontend-copy';
import { FrontendCopyLocales } from '@/lib/i18n/frontend-copy-locales';
import { DocumentCompression } from '@/lib/document/document-compression';
import { StorefrontDocumentPlan } from '@/lib/document/storefront-document-plan';
import { StorefrontDocumentAssets } from '@/lib/document/storefront-document-assets';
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
    // Every language of the storefront copy: the browser runtime carries English only.
    FrontendCopyLocales.register();
    const route = await StorefrontDocumentRouting.decide(request, FrontendCopy, timing);
    if (route.isHolding) return HoldingPage.response(await SiteVisibilityVerdict.holdingMessage());
    return StorefrontDocumentRenderer.document(route, request, timing);
  }

  private static async document(route: DocumentRoute, request: StorefrontDocumentRequest, timing: DocumentRenderTiming): Promise<Response> {
    if (request.planOnly) {
      // The plan and what the theme render needs, as data: whoever renders the document takes it from here.
      const answer = await DocumentPlanAnswer.of(route, timing, StorefrontDocumentAssets.INSTANCE);
      return new Response(JSON.stringify(answer), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Fc-Document-Plan': '1' } });
    }
    const themeRender = route.renderRequest();
    const [document, markup] = await Promise.all([
      DocumentPlanGatherer.gather(route.planRequest(), timing, StorefrontDocumentAssets.INSTANCE),
      timing.measure('themeRender', ThemeServerRenderer.render({ ...themeRender, timing })),
    ]);
    const html = StorefrontDocumentPlan.assemble(document, markup, timing);
    const encoded = timing.measureSync('compress', () => DocumentCompression.encode(html, request.acceptEncoding));
    const headers = new Headers(DocumentCompression.headers(encoded.encoding));
    headers.set('Server-Timing', timing.header(SiteRevisionMemo.timingEntries()));
    return new NextResponse(encoded.body as unknown as BodyInit, { status: route.document.status || 200, headers });
  }
}
