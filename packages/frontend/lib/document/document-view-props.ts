import { IDocumentPlan, ThemeHeadModel } from '@fromcode119/document-plan';
import { InjectionElements } from '@/lib/injection-elements';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';
import { FrameworkLocalePacks } from '@fromcode119/react/i18n/framework-locale-packs';
import { FrontendCopyLocales } from '@/lib/i18n/frontend-copy-locales';

/**
 * What `DocumentView` takes, built from a plan and the server-rendered theme. It reads nothing but those two,
 * so the process that renders the document needs no access to the api.
 */
export class DocumentViewProps {
  static of(plan: IDocumentPlan, markup: ThemeSsrMarkup | null): Record<string, unknown> {
    const runtimeConfig = {
      apiUrl: plan.apiUrl,
      // The plugins whose components this render actually MOUNTED: their registrations are needed
      // BEFORE hydration, so the runtime loads them eagerly instead of on browser idle. Every other
      // plugin still loads on idle — none is skipped, because a component a page shows only after an
      // interaction (a checkout drawer's booking calendar) is never mounted by the server render.
      usedPlugins: markup?.usedPlugins ?? [],
      locale: plan.locale,
      content: plan.content,
      layoutName: plan.layoutName,
      ssrRendersContentSlot: Boolean(markup?.rendersContentSlot),
      pageKind: plan.pageKind,
      notFoundPath: plan.notFoundPath,
      frontend: plan.frontend,
      ...DocumentViewProps.inlineTranslations(plan.translations, markup?.translationPaths),
      // The framework's own copy in THIS page's language only (empty for English, which the runtime
      // carries): the runtime bundle ships no other language, and registers this one before hydrating.
      frameworkCopy: FrameworkLocalePacks.forLocale(plan.locale),
      frontendCopy: FrontendCopyLocales.forLocale(plan.locale),
    };
    return {
      lang: plan.locale, page: plan.page, site: plan.site, theme: plan.theme ? ThemeHeadModel.fromData(plan.theme) : null, markup,
      headInjections: InjectionElements.elementsOf(plan.headInjections),
      bodyStartInjections: InjectionElements.elementsOf(plan.bodyStartInjections),
      schema: plan.schema, pageDocPrefetch: plan.pageDocPrefetch, runtimeConfig,
      preview: plan.preview, contentPreview: plan.contentPreview, nonProduction: plan.nonProduction,
      runtimeScriptPath: plan.runtimeScriptPath, layoutInlineCss: plan.layoutInlineCss, layoutCssPath: plan.layoutCssPath, inlineScripts: plan.inlineScripts, bannerCss: plan.bannerCss, status: plan.status,
    };
  }

  /**
   * The translations the document carries. Every active plugin's dictionary was ~480 KB of the HTML
   * on a shop site — more than the page itself — so a server-rendered page inlines only the key
   * paths its render read; hydration needs exactly those, and the provider loads the rest once
   * mounted. Without a server render the browser paints from scratch, so it gets the whole set.
   */
  private static inlineTranslations(all: Record<string, unknown>, paths: string[] | undefined): { translations: Record<string, unknown>; translationsComplete: boolean } {
    if (!paths) return { translations: all, translationsComplete: true };
    const translations: Record<string, unknown> = {};
    const taken: string[] = [];
    // Sorted, so a subtree comes before the keys inside it and those keys are skipped — writing into
    // a subtree copied by reference would edit the cached dictionary.
    for (const path of [...paths].sort()) {
      if (taken.some((prefix) => path.startsWith(`${prefix}.`))) continue;
      const parts = path.split('.');
      let source: unknown = all;
      for (const part of parts) source = source && typeof source === 'object' ? (source as Record<string, unknown>)[part] : undefined;
      if (source === undefined) continue;
      let target = translations;
      for (const part of parts.slice(0, -1)) target = (target[part] ??= {}) as Record<string, unknown>;
      target[parts[parts.length - 1]] = source;
      taken.push(path);
    }
    return { translations, translationsComplete: false };
  }
}
