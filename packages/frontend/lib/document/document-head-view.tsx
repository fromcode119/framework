import { IDocumentInlineScripts, ThemeHeadModel } from '@fromcode119/document-plan';
import { PagePrefetchScriptView } from '@/components/page-prefetch-script';
import { Metadata } from 'next';
import { ReactElement, ReactNode } from 'react';
import { MetadataHeadView } from '@/lib/document/metadata-head-view';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';

/**
 * The `<head>` of the islands document. Same content as the App Router head, as plain elements:
 *
 *  - charset + viewport (Next emitted these itself);
 *  - the pre-paint colour-scheme restore script, and the one that says whether a session exists (`SessionBootScript`);
 *  - the early-interaction buffer, which holds taps made before the runtime boots (EarlyInteractionBuffer);
 *  - the page metadata (title, description, canonical, robots, Open Graph, Twitter, icons);
 *  - the plugin default sheets, which must sit AHEAD of the theme's stylesheet — the same order the
 *    plugin gives them in the browser with `head.prepend`;
 *  - the theme's contribution (`ThemeHeadModel`): preconnect/preload hints as `<link>`s, declared head
 *    links, theme variables + inlined CSS, prefetch script, entry meta, the stylesheet injector — no theme-entry `modulepreload`, since the runtime boots on intent;
 *  - the server-rendered theme's lifted head: the
 *    emotion groups with `data-emotion` VERBATIM so emotion's browser cache adopts them, then the LCP
 *    image preloads;
 *  - plugin head injections;
 *  - the runtime injector (`RuntimeBootTrigger`): one classic `<script>` appended on the first sign of
 *    visitor intent or after an idle fallback, the only JavaScript delivery this document has.
 */
export class DocumentHeadView {
  static render({ page, site, theme, markup, injections, runtimeScriptPath, layoutInlineCss, layoutCssPath, inlineScripts }: {
    page: Metadata;
    site: Metadata;
    theme: ThemeHeadModel | null;
    markup: ThemeSsrMarkup | null;
    injections: ReactElement[];
    runtimeScriptPath: string;
    /** The framework's layout CSS, inlined; see `FrontendLayoutStylesheets`. */
    layoutInlineCss: string;
    /** The same CSS as a file the browser keeps, for a page that links its theme's stylesheets too. */
    layoutCssPath?: string;
    inlineScripts: IDocumentInlineScripts;
  }): ReactNode {
    return (
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script dangerouslySetInnerHTML={{ __html: inlineScripts.colorScheme }} />
        <script dangerouslySetInnerHTML={{ __html: inlineScripts.session }} />
        <script dangerouslySetInnerHTML={{ __html: inlineScripts.earlyInteraction }} />
        <MetadataHeadView.render page={page} site={site} />
        {DocumentHeadView.layoutCss(theme, layoutInlineCss, layoutCssPath)}
        {markup ? DocumentHeadView.pluginDefaults(markup) : null}
        {theme ? DocumentHeadView.themeHead(theme) : null}
        {markup ? DocumentHeadView.liftedHead(markup) : null}
        {injections}
        {runtimeScriptPath ? <script dangerouslySetInnerHTML={{ __html: inlineScripts.runtimeBoot }} /> : null}
      </head>
    );
  }

  /**
   * Linked where the theme's own sheets are linked (a page whose visitor opens one after another: the browser keeps
   * the file), inlined everywhere else.
   */
  private static layoutCss(theme: ThemeHeadModel | null, inlineCss: string, path = ''): ReactNode {
    if (path && theme && !theme.inlinedCss && theme.fallbackCssHrefs.length) return <link id="fc-framework-baseline" rel="stylesheet" href={path} />;
    return inlineCss ? <style id="fc-framework-baseline" data-fc-sheets={path || undefined} dangerouslySetInnerHTML={{ __html: inlineCss }} /> : null;
  }

  private static themeHead(theme: ThemeHeadModel): ReactNode {
    return (
      <>
        {theme.apiUrl ? <link rel="preconnect" href={theme.apiUrl} crossOrigin="anonymous" /> : null}
        {theme.preloadLinks.map((link, i) => <link key={`pl-${i}`} {...link.elementProps} as={link.as || 'fetch'} />)}
        {theme.lcpPreload ? (
          <link
            rel="preload"
            as="image"
            href={theme.lcpPreload.href}
            fetchPriority="high"
            {...(theme.lcpPreload.imageSrcSet ? { imageSrcSet: theme.lcpPreload.imageSrcSet } : {})}
            {...(theme.lcpPreload.imageSizes ? { imageSizes: theme.lcpPreload.imageSizes } : {})}
          />
        ) : null}
        {theme.elementLinks.map((link, i) => <link key={`hl-${i}`} {...link.elementProps} />)}
        {theme.cssVariables ? <style id="fc-theme-variables" dangerouslySetInnerHTML={{ __html: theme.cssVariables }} /> : null}
        {theme.fallbackCssHrefs.map((href) => <link key={href} data-theme={theme.slug} rel="stylesheet" href={href} />)}
        {theme.inlinedCss ? <style data-theme={theme.slug} data-fc-sheets={theme.inlinedCssHrefs.join(' ') || undefined} dangerouslySetInnerHTML={{ __html: theme.inlinedCss }} /> : null}
        {/* The theme's boot script, inlined so it runs at FIRST PAINT rather than behind the bundle
            chain — see `ThemeHeadLoader.loadBootScript`. */}
        {theme.inlinedBootScript ? <script dangerouslySetInnerHTML={{ __html: theme.inlinedBootScript }} /> : null}
        <PagePrefetchScriptView.render payload={theme.prefetchData} />
        {theme.versionedEntryUrl ? <meta name="fromcode:theme-entry" content={theme.versionedEntryUrl} /> : null}
        {/* No `modulepreload` for the theme entry here: this document boots its runtime on the visitor's
            first intent (`RuntimeBootTrigger`), so a parse-time hint only spends the first round trips on
            script nothing on the first paint uses. Lantern counts every byte requested before FCP/LCP,
            low priority or not — on a phone the hint alone cost the page ~10 points. */}
        {theme.injectorScript ? <script dangerouslySetInnerHTML={{ __html: theme.injectorScript }} /> : null}
      </>
    );
  }

  /** Plugin sheets from installed files. Ahead of the theme's stylesheet, so a theme rule of equal weight wins. */
  private static pluginDefaults(markup: ThemeSsrMarkup): ReactNode {
    return markup.pluginStyles.map((style) => (
      <style key={style.href} data-fc-plugin-default={style.key} dangerouslySetInnerHTML={{ __html: style.css }} />
    ));
  }

  /** Server-generated emotion CSS from the theme's own style objects — never request input — and the image preloads. */
  private static liftedHead(markup: ThemeSsrMarkup): ReactNode {
    return (
      <>
        {markup.styleGroups.map((group) => (
          <style key={group.href} data-emotion={group.dataEmotion} dangerouslySetInnerHTML={{ __html: group.css }} />
        ))}
        {markup.imagePreloads.map((href) => (
          <link key={href} rel="preload" as="image" href={href} fetchPriority="high" />
        ))}
      </>
    );
  }
}
