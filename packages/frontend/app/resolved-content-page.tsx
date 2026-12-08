import { LocaleUrlStrategy } from '@fromcode119/core/client';
import { DynamicContentClient } from '@/app/components/view/dynamic-content-client.client';
import { PageDocPrefetchView } from '@/components/page-doc-prefetch';
import { ThemeSsrHeadView } from '@/components/theme-ssr-head';
import { FrontendLocaleService } from '@/lib/frontend-locale-service';
import { ThemeServerRenderer } from '@/lib/ssr/theme-server-renderer';
import { StorefrontPageKind } from '@/runtime/storefront-page-kind';
import { ResolvedContentMetadata } from '@/lib/resolved-content-metadata';
import { StructuredDataScriptsView } from '@/components/structured-data-scripts';

/**
 * One resolved content document → the page tree, with the theme rendered on the server.
 *
 * Every App Router page that shows a themed content document goes through here: the catch-all content
 * route and the native routes that brand themselves with a seeded page (`/unsubscribe`, `/files/<token>`).
 * Those two used to hand the document straight to `DynamicContentClient` without a server render, so they
 * shipped an empty body and painted only once the browser had booted the theme.
 */
export class ResolvedContentPage {
  static async render(args: {
    content: unknown;
    strategy: LocaleUrlStrategy;
    resolutionType: string | undefined;
    requestPath: string;
    resolutionPlugin?: string;
  }) {
    const { content, strategy, resolutionType, requestPath } = args;
    const resolutionPlugin = args.resolutionPlugin || '';
    const locale = await FrontendLocaleService.resolveDocumentLocale(strategy);
    // Same head-data query generateMetadata built, so the per-request cache serves both from one fetch.
    const schema = await ResolvedContentMetadata.buildStructuredData((content as Record<string, unknown> | null) || null, resolutionType, requestPath);
    // `StorefrontPageKind.CONTENT` mirrors DynamicContentClient's own content wrapper, so the box the
    // server paints is the box the client fills in — and the box the runtime's client twin hydrates.
    const ssrMarkup = await ThemeServerRenderer.render({
      content,
      locale,
      contentClassName: StorefrontPageKind.CONTENT.contentClassName,
      contentStyle: StorefrontPageKind.CONTENT.contentStyle,
      requestPath,
      resolutionPlugin,
      resolutionType,
    });
    return (
      <>
        {/* Emotion styles + LCP image preload, hoisted into <head> by React. */}
        {ssrMarkup ? <ThemeSsrHeadView.render markup={ssrMarkup} /> : null}
        {/* JSON-LD structured data — body-rendered; Next's Metadata API cannot carry it. */}
        <StructuredDataScriptsView.render schema={schema} />
        {/* Page-scoped data prefetch (theme.json `fromPage` entries) — body script, pre-theme-boot. */}
        <PageDocPrefetchView.render content={content} plugin={resolutionPlugin} type={resolutionType || ''} />
        <DynamicContentClient content={content} ssrHtml={ssrMarkup?.bodyHtml || ''} ssrRendersContentSlot={Boolean(ssrMarkup?.rendersContentSlot)} />
      </>
    );
  }
}
