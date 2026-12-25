import { SystemConstants } from '@fromcode119/core/client';
import { IDocumentAssets } from '../interfaces/document-assets.interface';
import { IDocumentPlan } from '../interfaces/document-plan.interface';
import { IDocumentPlanRequest } from '../interfaces/document-plan-request.interface';
import { FrontendConfigCache } from '../resolution/frontend-config-cache';
import { ServerApiPaths } from '../server-api/server-api-paths';
import { DocumentRenderTiming } from './document/document-render-timing';
import { SiteVisibilityVerdict } from './document/site-visibility-verdict';
import { ThemeHeadLoader } from './document/theme-head-loader';
import { FrontendTranslationsCache } from './frontend-translations-cache';
import { PluginInjectionRenderer } from './plugin-injection-renderer';
import { ResolvedContentMetadata } from './resolved-content-metadata';
import { AccountPagePrefetcher } from './theme/account-page-prefetcher';
import { PageDocPrefetchRequestCache } from './theme/page-doc-prefetch-request-cache';

/**
 * The first half of a document: everything the page needs from the api and the site's settings, resolved
 * into an `IDocumentPlan` (plain data). The process that renders the HTML adds only its own build's assets,
 * so the plan can be gathered wherever the api is and rendered anywhere.
 */
export class DocumentPlanGatherer {
  static async gather(args: IDocumentPlanRequest, timing: DocumentRenderTiming, assets: IDocumentAssets): Promise<IDocumentPlan> {
    const content = (args.content as Record<string, unknown> | null) || null;
    const { locale } = args;
    const [page, site, schema, theme, headInjections, bodyStartInjections, frontend, translations, pageRecords, accountRecords] = await Promise.all([
      // The robots directive is the FRAMEWORK's last word, applied after whichever plugin built the
      // head. A 404 is never indexable, and neither is a site that has not been published — that is
      // a fact about the site, not about its content, so no plugin gets to contradict it and it
      // holds even when the plugin that would normally set robots is inactive. Nor is a page whose address
      // carries a credential (`unlisted`): any token answers there, valid or not.
      timing.measure('metadata', ResolvedContentMetadata.buildEnriched(content, args.resolutionType, args.url, locale)
        .then(async (built) => (args.status === 404 || args.status === 410 || args.unlisted === true || !(await SiteVisibilityVerdict.indexableOrUntenanted())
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
      timing.measure('account', AccountPagePrefetcher.read(locale)),
    ]);
    const publicSettings = ((frontend as Record<string, unknown> | null)?.publicSettings || {}) as Record<string, unknown>;
    return {
      locale,
      status: args.status || 200,
      content,
      layoutName: args.layoutName,
      pageKind: args.pageKind,
      notFoundPath: args.notFoundPath || '',
      apiUrl: ServerApiPaths.buildPublicApiBaseUrl(),
      page, site, schema,
      theme: theme ? theme.toData() : null,
      headInjections, bodyStartInjections,
      frontend: (frontend || {}) as Record<string, unknown>,
      translations,
      pageDocPrefetch: { ...pageRecords, ...accountRecords },
      // The render already got this far, so the site is either published or this caller may preview
      // it. Only the second case says so on screen.
      preview: await SiteVisibilityVerdict.isPreview(),
      contentPreview: args.contentPreview === true,
      // The islands document said nothing about a non-production site while the root layout did.
      nonProduction: await SiteVisibilityVerdict.isNonProduction(),
      runtimeScriptPath: assets.runtimeScriptPath(),
      layoutInlineCss: assets.layoutInlineCss(),
      layoutCssPath: assets.layoutCssPath(),
      inlineScripts: assets.inlineScripts(),
      bannerCss: assets.bannerCss(),
      // The site's "Hide email addresses and phone numbers from harvesters" (Settings → Security). Only 'true'
      // is on — the rule the admin's switch reads, so the storefront never protects what the admin shows off.
      protectContacts: String(publicSettings[SystemConstants.META_KEY.CONTACT_DETAIL_PROTECTION] ?? '').trim() === 'true',
    };
  }

}
