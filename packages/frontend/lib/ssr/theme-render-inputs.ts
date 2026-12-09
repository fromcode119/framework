import { FrontendConfigCache } from '@/lib/frontend-config-cache';
import { FrontendTranslationsCache } from '@/lib/frontend-translations-cache';
import { ThemePrefetchRequestCache } from '@/lib/theme/theme-prefetch-request-cache';
import { PageDocPrefetchRequestCache } from '@/lib/theme/page-doc-prefetch-request-cache';
import { DocumentRenderTiming } from '@/lib/document/document-render-timing';
import { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';
import { ThemeRenderSettings } from '@/lib/ssr/host/theme-render-settings';
import { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import { IThemeRenderInputs } from '@/lib/ssr/interfaces/theme-render-inputs.interface';

/**
 * Everything one theme render reads, gathered: the site's frontend config, its translations, both prefetch passes
 * and the page itself, as the request a render host takes. Shared by the render in this process and by the plan the
 * native front asks for, so both draw the page from the same inputs.
 */
export class ThemeRenderInputs {
  /** Null when the site has no active theme. */
  static async gather(args: {
    content: unknown;
    locale: string;
    contentClassName: string;
    contentStyle: Record<string, string> | null;
    notFoundPath?: string;
    requestPath: string;
    requestOrigin?: string;
    requestSearch?: string;
    resolutionPlugin?: string;
    resolutionType?: string;
  }, timing: DocumentRenderTiming): Promise<IThemeRenderInputs | null> {
    const { content, locale, contentClassName, contentStyle, notFoundPath, requestPath } = args;
    const requestOrigin = args.requestOrigin || '';
    const requestSearch = args.requestSearch || '';
    // Started before anything is awaited: neither depends on the config or the theme, and both are
    // per-request cached, so kicking them off here overlaps their round-trips with the theme boot.
    const translationsRequest = FrontendTranslationsCache.read(locale);
    // BOTH prefetch passes, exactly what the browser receives: the theme's page-agnostic entries (its
    // navigation menus) AND the page-scoped ones.
    const prefetchRequest = Promise.all([
      timing.measure('themePrefetch', ThemePrefetchRequestCache.read(locale)),
      PageDocPrefetchRequestCache.read(content, requestSearch, args.resolutionPlugin || '', args.resolutionType || '', locale),
    ]).then(([themeWide, pageScoped]) => ({ ...themeWide, ...pageScoped }));

    const config = (await FrontendConfigCache.read()) || {};
    const generation = ThemeSsrGeneration.from(config);
    if (!generation.themeSlug) return null;
    const settings = ThemeRenderSettings.from(config);
    const [serverTranslations, prefetched] = await timing.measure('themeInputs', Promise.all([translationsRequest, prefetchRequest]));
    const request: IThemeRenderRequest = { content, locale, contentClassName, contentStyle, notFoundPath, requestPath, requestOrigin, requestSearch, config, serverTranslations, prefetched };
    return { request, generation, settings, config };
  }
}
