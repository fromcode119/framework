import { SystemConstants } from '@fromcode119/core/client';
import { ColorSchemeBootScript } from '@/lib/color-scheme-boot-script';
import { EarlyInteractionBuffer } from '@/lib/document/early-interaction-buffer';
import { RuntimeBootTrigger } from '@/lib/document/runtime-boot-trigger';
import { SitePreviewBannerStylesheet } from '@/lib/document/site-preview-banner-stylesheet';
import { DocumentContactProtection } from '@/lib/contact/document-contact-protection';
import { DocumentViewProps } from '@/lib/document/document-view-props';
import { DocumentCompression } from '@/lib/document/document-compression';
import { DocumentMarkupRenderer } from '@/lib/document/document-markup-renderer';
import { DocumentRenderTiming } from '@/lib/document/document-render-timing';
import { DocumentView } from '@/lib/document/document-view';
import { FrontendLayoutStylesheets } from '@/lib/document/frontend-layout-stylesheets';
import { FrontendRuntimeAssetManifest } from '@/lib/document/frontend-runtime-asset-manifest';
import { IDocumentPlan } from '@/lib/document/interfaces/document-plan.interface';
import { SiteVisibilityVerdict } from '@/lib/document/site-visibility-verdict';
import { ThemeHeadLoader } from '@/lib/document/theme-head-loader';
import { FrontendConfigCache } from '@/lib/frontend-config-cache';
import { FrontendTranslationsCache } from '@/lib/frontend-translations-cache';
import { PluginInjectionRenderer } from '@/lib/plugin-injection-renderer';
import { ResolvedContentMetadata } from '@/lib/resolved-content-metadata';
import { ServerApiPaths } from '@/lib/server-api/server-api-paths';
import { PageDocPrefetchRequestCache } from '@/lib/theme/page-doc-prefetch-request-cache';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';
import { StorefrontPageKind } from '@/runtime/storefront-page-kind';

/**
 * A document in two halves. `gather` resolves everything the page needs from the api and the site's
 * settings into an `IDocumentPlan` (plain data); `assemble` turns a plan and the server-rendered theme into
 * the final bytes. The halves share nothing but the plan, so they can run in different processes.
 */
export class StorefrontDocumentPlan {
  static async gather(args: {
    content: unknown; resolutionType: string | undefined; resolutionPlugin?: string; url: string; requestSearch: string; layoutName: string; pageKind: StorefrontPageKind; locale: string;
    status?: number; notFoundPath?: string; contentPreview?: boolean;
  }, timing: DocumentRenderTiming): Promise<IDocumentPlan> {
    const content = (args.content as Record<string, unknown> | null) || null;
    const { locale } = args;
    const [page, site, schema, theme, headInjections, bodyStartInjections, frontend, translations, pageDocPrefetch] = await Promise.all([
      // The robots directive is the FRAMEWORK's last word, applied after whichever plugin built the
      // head. A 404 is never indexable, and neither is a site that has not been published — that is
      // a fact about the site, not about its content, so no plugin gets to contradict it and it
      // holds even when the plugin that would normally set robots is inactive.
      timing.measure('metadata', ResolvedContentMetadata.buildEnriched(content, args.resolutionType, args.url, locale)
        .then(async (built) => (args.status === 404 || args.status === 410 || !(await SiteVisibilityVerdict.indexableOrUntenanted())
          ? { ...built, robots: { index: false, follow: false }, alternates: built.alternates?.canonical ? { canonical: built.alternates.canonical } : undefined }
          : built))),
      timing.measure('site', ResolvedContentMetadata.buildSiteMetadata()),
      timing.measure('schema', ResolvedContentMetadata.buildStructuredData(content, args.resolutionType, args.url)),
      timing.measure('themeHead', ThemeHeadLoader.load(locale)),
      timing.measure('headInjections', PluginInjectionRenderer.loadHeadDescriptors()),
      timing.measure('bodyInjections', PluginInjectionRenderer.loadBodyStartDescriptors()),
      timing.measure('frontendConfig', FrontendConfigCache.read()),
      timing.measure('translations', FrontendTranslationsCache.read(locale)),
      timing.measure('prefetch', PageDocPrefetchRequestCache.read(args.content, args.requestSearch, args.resolutionPlugin || '', args.resolutionType || '', locale)),
    ]);
    const publicSettings = ((frontend as Record<string, unknown> | null)?.publicSettings || {}) as Record<string, unknown>;
    return {
      locale,
      status: args.status || 200,
      content,
      layoutName: args.layoutName,
      pageKind: args.pageKind.value,
      notFoundPath: args.notFoundPath || '',
      apiUrl: ServerApiPaths.buildPublicApiBaseUrl(),
      page, site, schema,
      theme: theme ? theme.toData() : null,
      headInjections, bodyStartInjections,
      frontend: (frontend || {}) as Record<string, unknown>,
      translations,
      pageDocPrefetch,
      // The render already got this far, so the site is either published or this caller may preview
      // it. Only the second case says so on screen.
      preview: await SiteVisibilityVerdict.isPreview(),
      contentPreview: args.contentPreview === true,
      // The islands document said nothing about a non-production site while the root layout did.
      nonProduction: await SiteVisibilityVerdict.isNonProduction(),
      runtimeScriptPath: FrontendRuntimeAssetManifest.runtimeScriptPath(),
      layoutInlineCss: FrontendLayoutStylesheets.inlineCss(),
      inlineScripts: {
        colorScheme: ColorSchemeBootScript.inlineScript(),
        earlyInteraction: EarlyInteractionBuffer.inlineScript(),
        runtimeBoot: FrontendRuntimeAssetManifest.runtimeScriptPath() ? RuntimeBootTrigger.inlineScript(FrontendRuntimeAssetManifest.runtimeScriptPath()) : '',
      },
      bannerCss: SitePreviewBannerStylesheet.css(),
      // The site's "Hide email addresses and phone numbers from harvesters" (Settings → Security). Only 'true'
      // is on — the rule the admin's switch reads, so the storefront never protects what the admin shows off.
      protectContacts: String(publicSettings[SystemConstants.META_KEY.CONTACT_DETAIL_PROTECTION] ?? '').trim() === 'true',
    };
  }

  /** The document's HTML, uncompressed, for a plan and the server-rendered theme. */
  static assemble(plan: IDocumentPlan, markup: ThemeSsrMarkup | null, timing: DocumentRenderTiming): string {
    const html = timing.measureSync('markup', () => DocumentMarkupRenderer.render(DocumentView.render, DocumentViewProps.of(plan, markup)));
    return `<!DOCTYPE html>${plan.protectContacts ? DocumentContactProtection.protect(html) : html}`;
  }
}
