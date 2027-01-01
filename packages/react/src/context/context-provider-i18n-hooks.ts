import React from 'react';
import { SystemApiPaths } from '@fromcode119/core/client';
import { ICollectionMetadata } from '@react/interfaces/collection-metadata.interface';
import { IMenuItem } from '@react/interfaces/menu-item.interface';
import { ISecondaryPanelState } from '@react/interfaces/secondary-panel-state.interface';
import { ContextProviderStateService } from '@react/context/context-provider-state-service';
import { FrontendI18nService } from '@react/context/frontend-i18n-service';
import { LateExtensionTexts } from '@react/context/late-extension-texts';

export class ContextProviderI18nHooks {
  /** Texts that failed to load are asked for again after 1 s, 2 s, 4 s… and never less often than this. */
  private static readonly LONGEST_RETRY_MS = 30_000;

  static useI18nRuntime(args: {
    api: any;
    locale: string;
    translations: Record<string, any>;
    registeredTranslations: Record<string, Record<string, any>>;
    themeTranslations: Record<string, Record<string, any>>;
    loadedConfigPathsRef: React.MutableRefObject<Set<string>>;
    setTranslations: React.Dispatch<React.SetStateAction<Record<string, any>>>;
    setRefreshVersion: React.Dispatch<React.SetStateAction<number>>;
    setMenuItems: React.Dispatch<React.SetStateAction<IMenuItem[]>>;
    setSecondaryPanel: React.Dispatch<React.SetStateAction<ISecondaryPanelState>>;
    setCollections: React.Dispatch<React.SetStateAction<ICollectionMetadata[]>>;
    /** Set when the initial `translations` were seeded for this locale: its first fetch is skipped. */
    seededTranslationsLocale?: string;
    /** Extensions whose texts are waited for when the server's answer lacks them (`LateExtensionTexts`). */
    activeExtensions?: string[];
  }) {
    const {
      api,
      locale,
      translations,
      registeredTranslations,
      themeTranslations,
      loadedConfigPathsRef,
      setTranslations,
      setRefreshVersion,
      setMenuItems,
      setSecondaryPanel,
      setCollections,
      seededTranslationsLocale,
      activeExtensions,
    } = args;

    // The locale of the most recent request. The console asks for the platform's language first and the
    // reader's once it knows it; two requests in flight can answer in either order, and the late English
    // one used to overwrite the Bulgarian — every server-translated plugin screen then read English.
    const latestLocaleRef = React.useRef('');
    const retryTimerRef = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    React.useEffect(() => () => clearTimeout(retryTimerRef.current), []);
    const loadTranslations = React.useCallback(async (newLocale: string, attempt: number = 0, noDedupe: boolean = false) => {
      clearTimeout(retryTimerRef.current);
      const requested = String(newLocale || '').trim() || 'en';
      latestLocaleRef.current = requested;
      try {
        const encodedLocale = encodeURIComponent(requested);
        const data = await api.get(`${SystemApiPaths.ALL.SYSTEM.I18N}?locale=${encodedLocale}`, { silent: true, noDedupe });
        if (latestLocaleRef.current !== requested) return;
        // Replace: this holds ONLY the server (active-locale) translations. Plugin/theme UI
        // translations registered via registerTranslations live in `registeredTranslations` (per
        // locale) and are layered on in `effectiveTranslations`, so they survive a (re)load here and
        // a locale switch no longer leaves stale keys from the previous language.
        setTranslations(data && typeof data === 'object' ? data : {});
      } catch (error) {
        console.warn('[I18n] Failed to load translations from:', error);
        if (latestLocaleRef.current !== requested) return;
        // Asked once and never again, a server that was restarting at that moment left every plugin
        // screen printing its keys until the reader reloaded the page. Asked again until it answers.
        retryTimerRef.current = setTimeout(
          () => void loadTranslations(requested, attempt + 1, noDedupe),
          Math.min(1000 * 2 ** attempt, ContextProviderI18nHooks.LONGEST_RETRY_MS),
        );
      }
    }, [api, setTranslations]);

    const [late] = React.useState(() => new LateExtensionTexts());
    // Never a shared answer: the one kept from a moment ago is the one that lacks them.
    late.follow(() => void loadTranslations(locale, 0, true), activeExtensions ?? []);
    React.useEffect(() => () => late.stop(), [late]);

    const triggerRefresh = React.useCallback(() => {
      late.restart();
      // What the loaded extensions registered stays: a bundle registers once, when it is evaluated, so
      // clearing it here left every extension's cards and screens missing until the page was reloaded.
      // `registerPlugins` drops what belongs to an extension that is no longer active.
      setRefreshVersion((value) => value + 1);
      setMenuItems([]);
      setSecondaryPanel(ContextProviderStateService.createEmptySecondaryPanelState());
      setCollections([]);
      loadedConfigPathsRef.current.delete(ContextProviderStateService.getFrontendConfigPath());
      loadTranslations(locale);
    }, [late, locale, loadTranslations, loadedConfigPathsRef, setRefreshVersion, setMenuItems, setSecondaryPanel, setCollections]);

    // Server translations (active-locale, from /system/i18n), then plugin registrations, then the
    // theme's — three layers in that fixed order, so the theme overrides a plugin default whichever
    // bundle registered first. Recomputes when the locale changes: no re-registration needed.
    const effectiveTranslations = React.useMemo(
      () => FrontendI18nService.resolveEffective(translations, registeredTranslations, locale, themeTranslations),
      [translations, registeredTranslations, themeTranslations, locale],
    );

    // Lookup lives in FrontendI18nService so the server-side pre-render of a theme resolves keys
    // through the SAME code — a second copy would drift, and drift here reads as text changing
    // between the server paint and hydration.
    const t = React.useCallback(
      (key: string, params: Record<string, any> = {}, defaultValue?: string) => {
        // The SERVER's texts are what may be late; an extension's bundle registers a few of its own besides.
        const isLate = FrontendI18nService.translate(effectiveTranslations, key) === key && late.isAwaited(translations, key);
        return isLate && !defaultValue ? '' : FrontendI18nService.translate(effectiveTranslations, key, params, defaultValue);
      },
      [translations, effectiveTranslations, late],
    );

    // A seeded provider (islands runtime) already holds this locale's server translations from the
    // document; fetching them again would only re-set identical state. The skip is consumed once, so a
    // locale switch — including back to the seeded one — loads as before.
    const seededLocaleRef = React.useRef(seededTranslationsLocale || '');
    React.useEffect(() => {
      if (seededLocaleRef.current && seededLocaleRef.current === locale) {
        seededLocaleRef.current = '';
        return;
      }
      seededLocaleRef.current = '';
      loadTranslations(locale);
    }, [locale, loadTranslations]);

    return { loadTranslations, triggerRefresh, effectiveTranslations, t };
  }
}
