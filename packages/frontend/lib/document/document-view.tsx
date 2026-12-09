import { PagePrefetchScriptView } from '@/components/page-prefetch-script';
import { Metadata } from 'next';
import { LocalizationUtils } from '@fromcode119/core/client';
import { ReactElement, ReactNode } from 'react';
import { IDocumentInlineScripts } from '@/lib/document/interfaces/document-inline-scripts.interface';
import { DocumentHeadView } from '@/lib/document/document-head-view';
import { ThemeHeadModel } from '@/lib/document/theme-head-model';
import { ThemeDataPrefetcher } from '@/lib/theme/theme-data-prefetcher';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';
import { StructuredDataScriptsView } from '@/components/structured-data-scripts';
import { StorefrontDocumentContract } from '@/lib/document/storefront-document-contract';
import { SitePreviewBannerView } from '@/lib/document/site-preview-banner-view';
import { SiteBannersView } from '@/lib/document/site-banners-view';
import { SiteEnvironmentBannerView } from '@/lib/document/site-environment-banner-view';

/**
 * The whole islands document as one synchronous React tree, rendered to static markup by
 * `StorefrontDocumentRenderer`. Nothing in here fetches: every input was resolved by the renderer.
 *
 * Body order: the preview banner (only when this render is a preview) → plugin body-start injections → `#fc-root` holding the server-rendered theme (the tree
 * `hydrateRoot` adopts; its innerHTML is `ThemeSsrMarkup.bodyHtml`, produced in this process by the
 * theme's own server bundle) → JSON-LD → the page-scoped prefetch script → the runtime config JSON.
 * The config is serialised with the prefetch script's escaping (`<`, `>`, `&` → unicode escapes), so
 * content can never close the script element.
 */
export class DocumentView {
  static render({ lang, page, site, theme, markup, headInjections, bodyStartInjections, preview, contentPreview, nonProduction, schema, pageDocPrefetch, runtimeConfig, runtimeScriptPath, layoutInlineCss, inlineScripts, bannerCss }: {
    lang: string;
    page: Metadata;
    site: Metadata;
    theme: ThemeHeadModel | null;
    markup: ThemeSsrMarkup | null;
    headInjections: ReactElement[];
    bodyStartInjections: ReactElement[];
    /** Whether this render is somebody looking at a site that is not published yet. */
    preview: boolean;
    /** Whether this page was read with the operator's preview rights (`?preview=1`). */
    contentPreview?: boolean;
    /** Whether the site is marked non-production — the same bar the root layout renders. */
    nonProduction: boolean;
    schema: string[];
    pageDocPrefetch: Record<string, unknown>;
    runtimeConfig: Record<string, unknown>;
    runtimeScriptPath: string;
    layoutInlineCss: string;
    inlineScripts: IDocumentInlineScripts;
    /** The status bars' stylesheet, as text. */
    bannerCss: string;
    status: number;
  }): ReactNode {
    return (
      <html lang={lang} dir={LocalizationUtils.textDirection(lang).value}>
        <DocumentHeadView.render page={page} site={site} theme={theme} markup={markup} injections={headInjections} runtimeScriptPath={runtimeScriptPath} layoutInlineCss={layoutInlineCss} inlineScripts={inlineScripts} />
        <body>
          {/* FIRST in the body, ahead of the theme and ahead of any plugin injection, so nothing a
              theme renders can sit above it or paint over it. */}
          <SiteBannersView.render css={bannerCss} bars={[
            SitePreviewBannerView.render({ visible: preview, locale: lang }),
            SitePreviewBannerView.renderContent({ visible: contentPreview === true && !preview, locale: lang }),
            SiteEnvironmentBannerView.render({ visible: nonProduction, locale: lang }),
          ]} />
          {bodyStartInjections}
          <div id={StorefrontDocumentContract.ROOT_ID} dangerouslySetInnerHTML={{ __html: markup?.bodyHtml || '' }} />
          <StructuredDataScriptsView.render schema={schema} />
          <PagePrefetchScriptView.render payload={pageDocPrefetch} />
          <script type="application/json" id={StorefrontDocumentContract.CONFIG_ELEMENT_ID} dangerouslySetInnerHTML={{ __html: ThemeDataPrefetcher.safeSerialize(runtimeConfig) }} />
        </body>
      </html>
    );
  }
}
