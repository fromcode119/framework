import { ServerApiUtils } from '@/lib/server-api/server-api';
import { ServerApiPaths } from '@/lib/server-api/server-api-paths';
import { FrontendConfigCache } from '@/lib/frontend-config-cache';
import { ThemePrefetchRequestCache } from '@/lib/theme/theme-prefetch-request-cache';
import { PageDocPrefetchRequestCache } from '@/lib/theme/page-doc-prefetch-request-cache';
import { FrontendTranslationsCache } from '@/lib/frontend-translations-cache';
import { ThemeRenderHost } from '@/lib/ssr/host/theme-render-host';
import { ThemeRenderHostPool } from '@/lib/ssr/host/theme-render-host-pool';
import { ThemeRenderSettings } from '@/lib/ssr/host/theme-render-settings';
import { ThemeInProcessWorlds } from '@/lib/ssr/theme-in-process-worlds';
import { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';
import { ThemeSsrRuntime } from '@/lib/ssr/theme-ssr-runtime';
import { ThemeWorldBuilder } from '@/lib/ssr/theme-world-builder';
import { ThemeWorldRenderer } from '@/lib/ssr/theme-world-renderer';
import { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';
import { DocumentRenderTiming } from '@/lib/document/document-render-timing';
import { TemplateRenderHost } from '@/lib/ssr/template/template-render-host';
import { TemplateRenderPool } from '@/lib/ssr/template/template-render-pool';
import { ProgramRenderCheck } from '@/lib/ssr/program/program-render-check';
import { ProgramRenderHost } from '@/lib/ssr/program/program-render-host';
import { ProgramRenderMode } from '@/lib/ssr/program/program-render-mode';
import { ProgramRenderPool } from '@/lib/ssr/program/program-render-pool';
import { ProgramNativeReport } from '@/lib/ssr/program/program-native-report';
import { ProgramTranslation } from '@/lib/ssr/program/program-translation';
import { SystemConstants } from '@fromcode119/core/client';

/**
 * Renders the active theme's layout AND the page's block flow to HTML on the server, so the storefront
 * ships painted pixels — navbar, logo, background, the page's blocks, footer — instead of the empty
 * shell it served before, where every pixel waited on hydration.
 *
 * Two artifacts feed it, both produced by `build-plugins.sh` and both mounted read-only:
 * `themes/<slug>/ui-ssr/entry.mjs` supplies the layouts, `plugins/<slug>/ui-ssr/entry.mjs` supplies the
 * storefront slot components — above all the content block flow, which owns everything inside the layout.
 *
 * WHERE the world lives (T5b): in a render host process of its own when this deployment shipped the
 * guest bundle (`ThemeRenderHost.available`), so a theme that throws, hangs or leaks cannot take the
 * storefront down; inside this process otherwise — `next dev`, or a build that skipped
 * `build:frontend-host` — and that fallback is said out loud once, because it is the weaker mode.
 *
 * Every failure path returns null, and null means the page renders exactly as it did before this class
 * existed. Server rendering must never be able to take the storefront down.
 */
export class ThemeServerRenderer {
  private static inProcessWarned = false;

  static async render(args: {
    content: unknown;
    locale: string;
    contentClassName: string;
    notFoundPath?: string;
    requestPath: string;
    requestOrigin?: string;
    requestSearch?: string;
    /** The plugin and collection type the content was resolved from (empty for a page no plugin owns). */
    resolutionPlugin?: string;
    resolutionType?: string;
    contentStyle: Record<string, string> | null;
    timing?: DocumentRenderTiming;
  }): Promise<ThemeSsrMarkup | null> {
    try {
      return await ThemeServerRenderer.renderOrThrow(args);
    } catch (error) {
      console.warn('[frontend] Theme server render skipped:', (error as Error)?.message || error);
      return null;
    }
  }

  private static async renderOrThrow(args: {
    content: unknown;
    locale: string;
    contentClassName: string;
    notFoundPath?: string;
    requestPath: string;
    requestOrigin?: string;
    requestSearch?: string;
    /** The plugin and collection type the content was resolved from (empty for a page no plugin owns). */
    resolutionPlugin?: string;
    resolutionType?: string;
    contentStyle: Record<string, string> | null;
    timing?: DocumentRenderTiming;
  }): Promise<ThemeSsrMarkup | null> {
    const { content, locale, contentClassName, contentStyle, notFoundPath, requestPath } = args;
    const requestOrigin = args.requestOrigin || '';
    const requestSearch = args.requestSearch || '';
    // Started before anything is awaited: neither depends on the config or the theme, and both are
    // per-request cached, so kicking them off here overlaps their round-trips with the theme boot
    // instead of adding two more serial hops to TTFB — which is 12% of this page's LCP.
    const translationsRequest = FrontendTranslationsCache.read(locale);
    // BOTH prefetch passes, exactly what the browser receives: the theme's page-agnostic entries (its
    // navigation menus) AND the page-scoped ones. Seeding only the page-scoped half left the theme's
    // navbar and footer reading `null` during render, so they painted their STATIC fallback menu and the
    // real navigation appeared only after the client booted — a visible change on every first load.
    const timing = args.timing ?? new DocumentRenderTiming();
    const prefetchRequest = Promise.all([
      timing.measure('themePrefetch', ThemePrefetchRequestCache.read(locale)),
      PageDocPrefetchRequestCache.read(content, requestSearch, args.resolutionPlugin || '', args.resolutionType || '', locale),
    ]).then(([themeWide, pageScoped]) => ({ ...themeWide, ...pageScoped }));

    const config = (await FrontendConfigCache.read()) || {};
    // The installed artifact versions, read off the config this render already needed — no extra fetch.
    const generation = ThemeSsrGeneration.from(config);
    if (!generation.themeSlug) return null;
    const settings = ThemeRenderSettings.from(config);
    const publicApiBaseUrl = ServerApiPaths.buildPublicApiBaseUrl();
    const [serverTranslations, prefetched] = await timing.measure('themeInputs', Promise.all([translationsRequest, prefetchRequest]));
    const request: IThemeRenderRequest = { content, locale, contentClassName, contentStyle, notFoundPath, requestPath, requestOrigin, requestSearch, config, serverTranslations, prefetched };

    const frontendDir = process.cwd();
    const siteId = String((config as { site?: { id?: unknown } }).site?.id ?? '');
    // The site's `ssr_renderer`: NATIVE serves the native renderer's page when it has one, COMPARE serves the
    // Node world's and checks the native one against it. Either way the Node world below is the fallback.
    const renderer = ProgramRenderMode.of(config);
    const available = ProgramRenderHost.available(frontendDir);
    ProgramNativeReport.page(siteId, renderer, available, generation);
    const isNative = renderer === SystemConstants.SSR_RENDERER_NATIVE;
    const native = renderer !== SystemConstants.SSR_RENDERER_NODE && available
      ? () => ProgramRenderPool.render({ generation, settings, frontendDir, request, siteId, refuseProblems: isNative })
      : null;
    // A program with parts lyite.js cannot run never serves a page: Node does, and the console says why.
    if (native && isNative && !ProgramTranslation.problemsOf(generation)?.length) {
      const markup = await timing.measure('themeNative', native());
      if (markup) {
        ThemeRenderHostPool.leave(siteId, generation.signature);
        ProgramNativeReport.served(siteId, true);
        return markup;
      }
    }
    const markup = await ThemeServerRenderer.renderInNode({ generation, settings, frontendDir, config, publicApiBaseUrl, request, siteId, timing, fallbackOnly: isNative });
    if (isNative && markup) ProgramNativeReport.served(siteId, false);
    if (native && markup && renderer === SystemConstants.SSR_RENDERER_COMPARE) ProgramRenderCheck.compare(markup, native(), requestPath, siteId);
    return markup;
  }

  /** The page from a Node world: the template renderer's when the theme ships templates, a render host's, or this process's. */
  private static async renderInNode(args: {
    generation: ThemeSsrGeneration;
    settings: ThemeRenderSettings;
    frontendDir: string;
    config: Record<string, unknown>;
    publicApiBaseUrl: string;
    request: IThemeRenderRequest;
    siteId: string;
    timing: DocumentRenderTiming;
    /** The site renders natively: this Node world only answers what the native renderer could not. */
    fallbackOnly: boolean;
  }): Promise<ThemeSsrMarkup | null> {
    const { generation, settings, frontendDir, config, publicApiBaseUrl, request, siteId, timing, fallbackOnly } = args;
    // A theme that ships templates renders through the template renderer: no JavaScript runtime in that
    // process. A page whose templates are not all there yet, or a renderer failure, falls through to the
    // Node world below, exactly as before.
    if (TemplateRenderHost.available(frontendDir) && TemplateRenderHost.themeHasTemplates(ThemeSsrRuntime.themesDir(), generation.themeSlug)) {
      const templated = await timing.measure('themeTemplates', TemplateRenderPool.render({
        generation, settings, frontendDir, themesDir: ThemeSsrRuntime.themesDir(), pluginsDir: ThemeSsrRuntime.pluginsDir(), request, siteId,
      }));
      if (templated && templated !== 'missing') return templated;
    }

    if (ThemeRenderHost.available(frontendDir)) {
      return timing.measure('themeHost', ThemeRenderHostPool.render({
        generation,
        settings,
        frontendDir,
        boot: { config, publicApiBaseUrl, themesDir: ThemeSsrRuntime.themesDir(), pluginsDir: ThemeSsrRuntime.pluginsDir(), frontendDir },
        request,
        siteId,
        retireWhenIdle: fallbackOnly,
      }));
    }

    if (!ThemeServerRenderer.inProcessWarned) {
      ThemeServerRenderer.inProcessWarned = true;
      console.warn(`[frontend] theme render hosts are not available (${ThemeRenderHost.GUEST_MAIN} not built): worlds render INSIDE the storefront process, so a theme fault can take the storefront down.`);
    }
    const world = await ThemeInProcessWorlds.boot(generation, settings.generationCap, publicApiBaseUrl);
    if (!world) return null;
    return ThemeWorldRenderer.renderOnDemand({ ...world, signature: generation.signature, themeSlug: generation.themeSlug, ...request });
  }

  /** Slugs of the plugins that ship a server bundle here — the ones whose registrations the server render sees in full. */
  static pluginsWithServerBundle(): string[] {
    return ThemeWorldBuilder.pluginsWithServerBundle();
  }
}
