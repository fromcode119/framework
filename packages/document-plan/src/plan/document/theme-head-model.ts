import { ILcpImagePreload } from '../../interfaces/lcp-image-preload.interface';
import { ThemeHeadLink } from './theme-head-link';

/**
 * Everything the active theme contributes to `<head>`, resolved once per request and rendered by two
 * consumers: `ThemeAssetsView` (the App Router layout, which also issues React's `preconnect()`/
 * `preload()` hints) and `DocumentHeadView` (the islands document, which emits the same hints as plain
 * `<link>` elements). The data is computed by `ThemeHeadLoader` so the two heads cannot drift; this class holds it,
 * with no access to the api, so a process that only renders can hold it too.
 */
export class ThemeHeadModel {
  /** Between two sheets of `inlinedCss`, so the storefront server can tell which file a rule is in (`page_css.rs`). */
  static readonly SHEET_END = '/*fc-sheet*/';

  constructor(
    readonly slug: string,
    readonly apiUrl: string,
    readonly cssVariables: string,
    readonly inlinedCss: string,
    readonly fallbackCssHrefs: string[],
    readonly headLinks: ThemeHeadLink[],
    /** The theme's boot script, inlined — see `loadBootScript`. */
    readonly inlinedBootScript: string,
    readonly externalStylesheets: string[],
    readonly versionedEntryUrl: string,
    readonly modulePreloadUrls: string[],
    readonly prefetchData: Record<string, unknown>,
    readonly lcpPreload: ILcpImagePreload | null,
    /** The files `inlinedCss` is made of, one for each part {@link SHEET_END} separates; empty when it was not inlined. */
    readonly inlinedCssHrefs: string[] = [],
  ) {}

  /** The model as plain data (what a document plan carries) and back; both ends build the same getters from it. */
  toData(): Record<string, unknown> {
    return {
      slug: this.slug, apiUrl: this.apiUrl, cssVariables: this.cssVariables, inlinedCss: this.inlinedCss, fallbackCssHrefs: this.fallbackCssHrefs,
      headLinks: this.headLinks.map((link) => link.toData()), inlinedBootScript: this.inlinedBootScript, externalStylesheets: this.externalStylesheets,
      versionedEntryUrl: this.versionedEntryUrl, modulePreloadUrls: this.modulePreloadUrls, prefetchData: this.prefetchData, lcpPreload: this.lcpPreload,
      inlinedCssHrefs: this.inlinedCssHrefs,
    };
  }

  static fromData(data: Record<string, any>): ThemeHeadModel {
    return new ThemeHeadModel(
      data.slug, data.apiUrl, data.cssVariables, data.inlinedCss, data.fallbackCssHrefs,
      data.headLinks.map((link: Record<string, string>) => ThemeHeadLink.fromData(link)), data.inlinedBootScript, data.externalStylesheets,
      data.versionedEntryUrl, data.modulePreloadUrls, data.prefetchData, data.lcpPreload, data.inlinedCssHrefs,
    );
  }

  /** Head links declared as `preload` (issued as hints, not elements, by the App Router head). */
  get preloadLinks(): ThemeHeadLink[] {
    return this.headLinks.filter((link) => link.isPreload);
  }

  /** Head links rendered as `<link>` elements: everything but preloads and external stylesheets. */
  get elementLinks(): ThemeHeadLink[] {
    return this.headLinks.filter((link) => !link.isPreload && !link.isExternalStylesheet);
  }

  /**
   * The theme entry and its chunks, warmed at PARSE time for the App Router head.
   *
   * These used to be created after the `load` event AND an idle slice; measured on `/technologies/php`
   * the theme did not finish mounting until about six seconds in. Starting the download at parse time
   * fixes that, at `fetchpriority="low"` so the 140 KB entry does not share the first round trips with
   * the fonts and the LCP image. Only the App Router layout (`ThemeAssets`) warms them: the islands
   * document boots on intent and emits none (see `DocumentHeadView`).
   *
   * NOT `modulepreload`: a module preload PARSES the file, and the bundle's bare specifiers (`react`,
   * `react/jsx-runtime`) resolve only through the runtime import map, which the runtime publishes after
   * it boots. A module parsed before the map keeps that resolution failure for the whole document, so a
   * head `modulepreload` made the theme import fail whenever the bundle arrived first ("Failed to resolve
   * module specifier"). A plain `preload as="script"` with `crossorigin` only fetches, and the later module
   * import reuses the response. It is created from a script because React 19 rewrites a rendered
   * `<link rel="preload" as="script">` without `crossOrigin`, and the bundle would then download twice.
   */
  get warmupUrls(): string[] {
    if (!this.versionedEntryUrl) return [];
    return [this.versionedEntryUrl, ...this.modulePreloadUrls];
  }

  /** The inline script that creates the {@link warmupUrls} preloads. */
  get warmupScript(): string {
    const urls = this.warmupUrls;
    if (!urls.length) return '';
    return `(function(){${ThemeHeadModel.scriptLiteral(urls)}.forEach(function(h){var l=document.createElement('link');l.rel='preload';l.as='script';l.crossOrigin='anonymous';l.setAttribute('fetchpriority','low');l.href=h;document.head.appendChild(l);});})();`;
  }

  /**
   * The inline script that swaps in the external stylesheets (`media="print"` then `all`). Built here,
   * verbatim from the App Router head, so both documents run the same bytes. The theme warm-ups
   * it used to carry are their own script — see `warmupScript`.
   */
  get injectorScript(): string {
    if (!this.externalStylesheets.length) return '';
    const sheets = this.externalStylesheets.map((href) =>
      `var f=document.createElement('link');f.rel='stylesheet';f.href=${ThemeHeadModel.scriptLiteral(href)};f.media='print';f.onload=function(){f.media='all';f.onload=null;};document.head.appendChild(f);`).join('');
    return `(function(){${sheets}})();`;
  }

  /**
   * A value as a JS literal that is safe inside an inline `<script>`: JSON alone would let a `</script>`
   * or `<!--` in a configured url end the script early, so `<`, `>`, `&` and the line separators are
   * written as unicode escapes.
   */
  private static scriptLiteral(value: unknown): string {
    return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  }
}
