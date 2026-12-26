import { ImpersonalVisitor } from '../../impersonal-visitor';
import { ServerApiHost } from '../../server-api/server-api-host';
import { ThemeAssetTextCache } from './theme-asset-text-cache';
import { ApiPathUtils, FrontendAssetVersionUrlService, PublicAssetUrlUtils, ThemePackageLayout } from '@fromcode119/core/client';
import { ServerApiPaths } from '../../server-api/server-api-paths';
import { FrontendConfigCache } from '../../resolution/frontend-config-cache';
import { ThemeCssUrlRewriter } from '../theme/theme-css-url-rewriter';
import { ThemeDataPrefetcher } from '../theme/theme-data-prefetcher';
import { ThemePrefetchRequestCache } from '../theme/theme-prefetch-request-cache';
import { ThemeHeadLink } from './theme-head-link';
import { ThemeHeadModel } from './theme-head-model';

/** Reads everything the active theme contributes to `<head>` from the api and the site's settings. */
export class ThemeHeadLoader {
  static async load(locale = ''): Promise<ThemeHeadModel | null> {
    const config = await FrontendConfigCache.read() as Record<string, any> | null;
    const theme = config?.activeTheme;
    if (!theme?.slug) return null;

    const cssVariables = typeof config?.cssVariables === 'string' ? config.cssVariables : '';
    const rawEntryUrl = String(theme.ui?.entry || '').trim();
    const absoluteEntryUrl = rawEntryUrl.startsWith('http') ? rawEntryUrl : '';
    const apiUrl = (absoluteEntryUrl ? new URL(absoluteEntryUrl).origin : '') || ServerApiPaths.buildPublicApiBaseUrl();
    const entryUrl = rawEntryUrl ? (absoluteEntryUrl || ApiPathUtils.themeUiAssetUrl(apiUrl, theme.slug, rawEntryUrl)) : '';
    // `assetVersion` is a digest of the theme's built files; `version` is a number someone edits. Prefer
    // the one that actually moves when the theme is rebuilt (see PublicAssetUrlUtils.themeAssetStamp).
    const assetStamp = PublicAssetUrlUtils.themeAssetStamp(theme);
    const versionedEntryUrl = FrontendAssetVersionUrlService.appendVersion(entryUrl, assetStamp);

    const headLinks = (Array.isArray(theme.ui?.headLinks) ? theme.ui.headLinks : [])
      .map((link: Record<string, string>) => ThemeHeadLink.from(link, apiUrl, String(theme.slug)))
      .filter((link: ThemeHeadLink | null): link is ThemeHeadLink => link !== null);
    const externalStylesheets = headLinks.filter((link: ThemeHeadLink) => link.isExternalStylesheet).map((link: ThemeHeadLink) => link.href);

    const [{ inlinedCss, inlinedCssHrefs, fallbackCssHrefs }, inlinedBootScript] = await Promise.all([
      ThemeHeadLoader.loadCss(theme, apiUrl, assetStamp),
      ThemeHeadLoader.loadBootScript(theme, apiUrl, assetStamp),
    ]);

    // Content-hashed chunks the api derived from the theme's ui/ directory — NOT `?v=`-versioned: bundle.js
    // imports them relatively and unversioned, and a modulepreload only pays off when its url is byte-identical.
    const modulePreloadUrls: string[] = (Array.isArray(theme.ui?.modulepreload) ? theme.ui.modulepreload : [])
      .map((file: string) => String(file || '').trim())
      .filter((fileName: string) => fileName && !fileName.includes('/') && !fileName.includes('\\'))
      .map((fileName: string) => ApiPathUtils.themeUiAssetUrl(apiUrl, theme.slug, fileName));

    const prefetchData = await ThemePrefetchRequestCache.read(locale);
    const prefetchApis = Array.isArray(theme.ui?.prefetchApis) ? theme.ui.prefetchApis : [];
    const lcpPreload = ThemeDataPrefetcher.extractLcpImageUrl(prefetchData, prefetchApis, apiUrl);

    return new ThemeHeadModel(
      String(theme.slug), apiUrl, cssVariables, inlinedCss, fallbackCssHrefs, headLinks, inlinedBootScript, externalStylesheets,
      versionedEntryUrl, modulePreloadUrls, prefetchData, lcpPreload, inlinedCssHrefs,
    );
  }

  /**
   * Theme CSS fetched server-side and inlined (no render-blocking external stylesheet); `<link>`
   * fallbacks when the fetch fails. Relative `url()` references resolve against the stylesheet, as
   * they would when linked. The files are named beside the text: the storefront server leaves the rules a page cannot
   * use to them (`page_css.rs`).
   */
  /**
   * The theme's own boot script, fetched server-side and INLINED in the head — the same treatment
   * `ui.css` already gets, for the same reason.
   *
   * A theme's interactive chrome lives in its React bundle, and that bundle is the last thing to
   * arrive: it is imported by the storefront runtime, which runs after `load`, behind a chain of
   * module fetches. On a deployment that serves theme assets uncached — which every local one does by
   * design — that put the theme's scroll reveals about SIX SECONDS after first paint. Anything a theme
   * wants to happen AT first paint therefore cannot live in the bundle, and until now a theme had no
   * way to say so: `ui.css` could be inlined, nothing else could.
   *
   * A theme writes `ThemePackageLayout.HEAD_SCRIPT_SOURCE` (`src/boot/head.ts`) and declares NOTHING:
   * the build compiles it to `ThemePackageLayout.HEAD_SCRIPT_ARTIFACT` and this resolves that name.
   * A theme naming its own `.js` artifact was the bug — the source is `.ts`, in a different
   * directory, and the hop between them lived nowhere. See ThemePackageLayout.
   *
   * The artifact is fetched over the internal API (never from request input), inlined verbatim, and
   * runs where it sits — before the body, in milliseconds, with no bundle and no network of its own.
   * The SHIPPED file has no imports because the bundler collapsed the source into one script; that
   * is the build's guarantee, not something the theme author writes around.
   */
  private static async loadBootScript(theme: Record<string, any>, apiUrl: string, assetStamp: string): Promise<string> {
    const bootFile = ThemePackageLayout.headScriptArtifact(theme);
    if (!bootFile || bootFile.includes('/') || bootFile.includes('\\')) return '';
    try {
      const publicHref = ApiPathUtils.themeUiAssetUrl(apiUrl, theme.slug, bootFile);
      const internalBase = ServerApiHost.transport().internalBase();
      const versioned = FrontendAssetVersionUrlService.appendVersion(publicHref, assetStamp);
      const source = await ThemeAssetTextCache.read(versioned.replace(apiUrl, internalBase), Boolean(assetStamp));
      if (source === null) return '';
      // `</script>` inside the source would close the tag it is being written into.
      return source.replace(/<\/script/gi, '<\\/script');
    } catch {
      return '';
    }
  }

  private static async loadCss(theme: Record<string, any>, apiUrl: string, assetStamp: string): Promise<{ inlinedCss: string; inlinedCssHrefs: string[]; fallbackCssHrefs: string[] }> {
    const cssPaths: string[] = Array.isArray(theme.ui?.css) ? theme.ui.css : [];
    if (!cssPaths.length) return { inlinedCss: '', inlinedCssHrefs: [], fallbackCssHrefs: [] };
    const publicHrefs = cssPaths.map((cssPath) => (cssPath.startsWith('http') ? cssPath : ApiPathUtils.themeUiAssetUrl(apiUrl, theme.slug, cssPath)));
    const linked = publicHrefs.map((href) => FrontendAssetVersionUrlService.appendVersion(href, assetStamp));
    // A page for somebody signed in is drawn and sent anew on every visit, to somebody who opens several in a row: the
    // browser keeps the theme's stylesheets instead of receiving them inside each page.
    if (await ImpersonalVisitor.isSomebody()) return { inlinedCss: '', inlinedCssHrefs: [], fallbackCssHrefs: linked };
    try {
      const internalBase = ServerApiHost.transport().internalBase();
      const cssResults = await Promise.all(publicHrefs.map(async (publicHref) => {
        const versionedPublicHref = FrontendAssetVersionUrlService.appendVersion(publicHref, assetStamp);
        const css = await ThemeAssetTextCache.read(versionedPublicHref.replace(apiUrl, internalBase), Boolean(assetStamp) && publicHref.startsWith(apiUrl));
        if (css === null) return '';
        return ThemeCssUrlRewriter.rewrite(css, publicHref);
      }));
      return { inlinedCss: cssResults.join(ThemeHeadModel.SHEET_END), inlinedCssHrefs: linked, fallbackCssHrefs: [] };
    } catch {
      return { inlinedCss: '', inlinedCssHrefs: [], fallbackCssHrefs: linked };
    }
  }
}
