import { ThemeSsrGeneration, ISharedTemplateValue } from '@fromcode119/document-plan';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { FrameworkTranslations } from '@fromcode119/react/i18n/framework-translations';
import { FrameworkLocalePacks } from '@fromcode119/react/i18n/framework-locale-packs';
import { FrontendI18nService } from '@fromcode119/react/context/frontend-i18n-service';

/**
 * The dictionary a template render reads, folded in the same layers as `ServerPluginContext` folds the
 * registrations a Node render world captures: the server dictionary, then the framework's packs and each
 * plugin's, then the theme's. A world gets the plugin and theme layers by importing their bundles, which
 * register the `i18n/<n>-<locale>.json` files beside `entry.mjs`; here the same files are read directly,
 * in the same order (theme, then the plugins in the generation's order), only for the render's language.
 */
export class TemplateTranslations {
  private static readonly FILE = /^\d+-(.+)\.json$/;
  private static readonly cache = new Map<string, Record<string, Record<string, unknown>>>();
  /**
   * The effective dictionary per server dictionary object, generation and language, with a name of its
   * own. The server dictionary is one object for every anonymous request at the site's revision, so a
   * page's words are folded once per revision and sent to the renderer once under that name.
   */
  private static readonly named = new WeakMap<object, Map<string, ISharedTemplateValue>>();
  private static sequence = 0;

  /** `effective`, folded once per server dictionary and named, so the renderer keeps it between renders. */
  static shared(args: Parameters<typeof TemplateTranslations.effective>[0]): ISharedTemplateValue {
    const key = `${args.generation.signature}|${args.locale}`;
    let byKey = TemplateTranslations.named.get(args.serverTranslations);
    if (!byKey) {
      byKey = new Map();
      TemplateTranslations.named.set(args.serverTranslations, byKey);
    }
    let named = byKey.get(key);
    if (!named) {
      TemplateTranslations.sequence += 1;
      named = { name: `t-${process.pid}-${TemplateTranslations.sequence}`, value: TemplateTranslations.effective(args) };
      byKey.set(key, named);
    }
    return named;
  }

  static effective(args: {
    generation: ThemeSsrGeneration;
    themesDir: string;
    pluginsDir: string;
    serverTranslations: Record<string, unknown>;
    locale: string;
  }): Record<string, unknown> {
    const { generation, themesDir, pluginsDir, serverTranslations, locale } = args;
    const only = FrontendI18nService.localesFor(locale);
    const plugins = TemplateTranslations.layer(`plugins|${generation.signature}|${locale}`, () => {
      // Every language of the framework copy: the barrel carries English only (the browser runtime ships it).
      FrameworkLocalePacks.register();
      let folded = FrontendI18nService.foldRegistration({}, FrameworkTranslations.packs(), only);
      for (const slug of generation.pluginSlugs) {
        folded = FrontendI18nService.foldRegistration(folded, TemplateTranslations.payload(path.join(pluginsDir, slug), only), only);
      }
      return folded;
    });
    const theme = TemplateTranslations.layer(`theme|${generation.signature}|${locale}`, () => {
      const themeDir = path.join(themesDir, generation.themeSlug);
      return FrontendI18nService.foldRegistration({}, { ...TemplateTranslations.payload(themeDir, only), ...TemplateTranslations.ownWords(themeDir, only) }, only);
    });
    return FrontendI18nService.resolveEffective(serverTranslations, plugins, locale, theme);
  }

  /**
   * A theme's own words, `src/i18n/<locale>.json` — where the theme scaffold puts them, the files its
   * boot registers as the `theme` layer, and a folder the packer keeps because runtime code reads it.
   */
  private static ownWords(themeDir: string, only: ReadonlySet<string>): Record<string, unknown> {
    const dir = path.join(themeDir, 'src', 'i18n');
    if (!existsSync(dir)) return {};
    const payload: Record<string, unknown> = {};
    for (const file of readdirSync(dir)) {
      const locale = file.endsWith('.json') ? file.slice(0, -'.json'.length) : '';
      if (!locale || !only.has(FrontendI18nService.normalizeLocale(locale))) continue;
      payload[locale] = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
    }
    return payload;
  }

  /** A package's `{ locale: dictionary }` for the languages this render reads. */
  private static payload(packageDir: string, only: ReadonlySet<string>): Record<string, unknown> {
    const dir = path.join(packageDir, 'ui-ssr', 'i18n');
    if (!existsSync(dir)) return {};
    const payload: Record<string, unknown> = {};
    for (const file of readdirSync(dir).sort((a, b) => parseInt(a, 10) - parseInt(b, 10))) {
      const locale = TemplateTranslations.FILE.exec(file)?.[1];
      if (!locale || !only.has(FrontendI18nService.normalizeLocale(locale))) continue;
      payload[locale] = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
    }
    return payload;
  }

  /** Folded layers are cached per generation and language: the files change only with a new generation. */
  private static layer(key: string, build: () => Record<string, Record<string, unknown>>): Record<string, Record<string, unknown>> {
    let folded = TemplateTranslations.cache.get(key);
    if (!folded) {
      folded = build();
      if (TemplateTranslations.cache.size > 64) TemplateTranslations.cache.clear();
      TemplateTranslations.cache.set(key, folded);
    }
    return folded;
  }
}
