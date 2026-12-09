import { FrontendI18nService } from '@fromcode119/react/context/frontend-i18n-service';
import { IEffectiveTranslationsEntry } from '@/lib/ssr/interfaces/effective-translations-entry.interface';

/**
 * The dictionary a server render reads, merged once per change instead of once per render.
 *
 * A render used to fold every captured `registerTranslations` payload and then merge the layers
 * (`FrontendI18nService.resolveEffective`) from scratch — about 1,400 `deepMerge` calls for one page,
 * all of them producing the same result as the page before.
 *
 * WHAT MAKES AN ENTRY STALE — the inputs themselves, never time:
 *  - the server dictionary is a `SiteRevisionMemo` payload, so it is the SAME object until the site's
 *    revision moves (an edit in the admin bumps it) and a new object after; entries hang off it in a
 *    `WeakMap`, so a changed dictionary finds nothing and a replaced one is collected with its entries;
 *  - the framework packs and each registration payload are compared by identity, so a plugin that
 *    registers late (a world that loads plugins on demand) rebuilds the entry;
 *  - the generation signature and the locale are part of the key.
 * A request that is not served from the memo carries its own dictionary object and never hits.
 */
export class EffectiveTranslationsCache {
  /** Generations and locales kept per server dictionary; the oldest goes first. */
  private static readonly MAX_PER_SOURCE = 16;

  private static readonly entries = new WeakMap<object, Map<string, IEffectiveTranslationsEntry>>();

  static resolve(args: {
    signature: string;
    locale: string;
    serverTranslations: Record<string, unknown>;
    frameworkTranslations: Record<string, Record<string, unknown>>;
    payloads: readonly Record<string, unknown>[];
    themePayloads: readonly Record<string, unknown>[];
  }): { registered: Record<string, Record<string, unknown>>; themeRegistered: Record<string, Record<string, unknown>>; dictionary: Record<string, unknown> } {
    const { signature, locale, serverTranslations, frameworkTranslations, payloads, themePayloads } = args;
    const key = `${signature}\u0000${FrontendI18nService.normalizeLocale(locale)}`;
    const perSource = EffectiveTranslationsCache.sourceEntries(serverTranslations);
    const kept = perSource?.get(key);
    if (
      kept &&
      EffectiveTranslationsCache.sameValues(kept.framework, frameworkTranslations) &&
      EffectiveTranslationsCache.sameList(kept.payloads, payloads) &&
      EffectiveTranslationsCache.sameList(kept.themePayloads, themePayloads)
    ) {
      return kept;
    }

    // Only this render's language: a bundle built with every language lazily then parses just the one it is asked for.
    const only = FrontendI18nService.localesFor(locale);
    let registered: Record<string, Record<string, unknown>> = FrontendI18nService.foldRegistration({}, frameworkTranslations, only);
    for (const payload of payloads) registered = FrontendI18nService.foldRegistration(registered, payload, only);
    let themeRegistered: Record<string, Record<string, unknown>> = {};
    for (const payload of themePayloads) themeRegistered = FrontendI18nService.foldRegistration(themeRegistered, payload, only);
    const dictionary = FrontendI18nService.resolveEffective(serverTranslations, registered, locale, themeRegistered);

    const entry: IEffectiveTranslationsEntry = {
      framework: frameworkTranslations,
      payloads: [...payloads],
      themePayloads: [...themePayloads],
      registered,
      themeRegistered,
      dictionary,
    };
    if (perSource) {
      perSource.delete(key);
      perSource.set(key, entry);
      while (perSource.size > EffectiveTranslationsCache.MAX_PER_SOURCE) perSource.delete(perSource.keys().next().value as string);
    }
    return entry;
  }

  /** The entries kept for one server dictionary — none for a value a `WeakMap` cannot key. */
  private static sourceEntries(source: unknown): Map<string, IEffectiveTranslationsEntry> | null {
    if (!source || typeof source !== 'object') return null;
    let found = EffectiveTranslationsCache.entries.get(source);
    if (!found) {
      found = new Map();
      EffectiveTranslationsCache.entries.set(source, found);
    }
    return found;
  }

  private static sameList(a: readonly unknown[], b: readonly unknown[]): boolean {
    return a.length === b.length && a.every((item, index) => item === b[index]);
  }

  /** Two `{ locale: pack }` maps hold the very same packs. */
  private static sameValues(a: Record<string, Record<string, unknown>>, b: Record<string, Record<string, unknown>>): boolean {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
  }
}
