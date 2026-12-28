import { ContextBridge } from '@react/context-bridge';
import { FrameworkTranslations } from '@react/i18n/framework-translations';
import ACCOUNT_BG from '@react/account/i18n/bg.json';
import ACCOUNT_ES from '@react/account/i18n/es.json';
import ACCOUNT_PT from '@react/account/i18n/pt.json';
import ACCOUNT_DE from '@react/account/i18n/de.json';
import ACCOUNT_FR from '@react/account/i18n/fr.json';
import ACCOUNT_IT from '@react/account/i18n/it.json';
import ACCOUNT_NL from '@react/account/i18n/nl.json';
import ACCOUNT_PL from '@react/account/i18n/pl.json';
import ACCOUNT_SV from '@react/account/i18n/sv.json';
import ACCOUNT_DA from '@react/account/i18n/da.json';
import ACCOUNT_NB from '@react/account/i18n/nb.json';
import ACCOUNT_FI from '@react/account/i18n/fi.json';
import AUTH_BG from '@react/auth/i18n/bg.json';
import AUTH_ES from '@react/auth/i18n/es.json';
import AUTH_PT from '@react/auth/i18n/pt.json';
import AUTH_DE from '@react/auth/i18n/de.json';
import AUTH_FR from '@react/auth/i18n/fr.json';
import AUTH_IT from '@react/auth/i18n/it.json';
import AUTH_NL from '@react/auth/i18n/nl.json';
import AUTH_PL from '@react/auth/i18n/pl.json';
import AUTH_SV from '@react/auth/i18n/sv.json';
import AUTH_DA from '@react/auth/i18n/da.json';
import AUTH_NB from '@react/auth/i18n/nb.json';
import AUTH_FI from '@react/auth/i18n/fi.json';
import CONTROLS_BG from '@react/controls/i18n/bg.json';
import CONTROLS_ES from '@react/controls/i18n/es.json';
import CONTROLS_PT from '@react/controls/i18n/pt.json';
import CONTROLS_DE from '@react/controls/i18n/de.json';
import CONTROLS_FR from '@react/controls/i18n/fr.json';
import CONTROLS_IT from '@react/controls/i18n/it.json';
import CONTROLS_NL from '@react/controls/i18n/nl.json';
import CONTROLS_PL from '@react/controls/i18n/pl.json';
import CONTROLS_SV from '@react/controls/i18n/sv.json';
import CONTROLS_DA from '@react/controls/i18n/da.json';
import CONTROLS_NB from '@react/controls/i18n/nb.json';
import CONTROLS_FI from '@react/controls/i18n/fi.json';
import FILES_BG from '@react/files/i18n/bg.json';
import FILES_ES from '@react/files/i18n/es.json';
import FILES_PT from '@react/files/i18n/pt.json';
import FILES_DE from '@react/files/i18n/de.json';
import FILES_FR from '@react/files/i18n/fr.json';
import FILES_IT from '@react/files/i18n/it.json';
import FILES_NL from '@react/files/i18n/nl.json';
import FILES_PL from '@react/files/i18n/pl.json';
import FILES_SV from '@react/files/i18n/sv.json';
import FILES_DA from '@react/files/i18n/da.json';
import FILES_NB from '@react/files/i18n/nb.json';
import FILES_FI from '@react/files/i18n/fi.json';
import NOTICE_BG from '@react/storefront-notice/i18n/bg.json';
import NOTICE_ES from '@react/storefront-notice/i18n/es.json';
import NOTICE_PT from '@react/storefront-notice/i18n/pt.json';
import NOTICE_DE from '@react/storefront-notice/i18n/de.json';
import NOTICE_FR from '@react/storefront-notice/i18n/fr.json';
import NOTICE_IT from '@react/storefront-notice/i18n/it.json';
import NOTICE_NL from '@react/storefront-notice/i18n/nl.json';
import NOTICE_PL from '@react/storefront-notice/i18n/pl.json';
import NOTICE_SV from '@react/storefront-notice/i18n/sv.json';
import NOTICE_DA from '@react/storefront-notice/i18n/da.json';
import NOTICE_NB from '@react/storefront-notice/i18n/nb.json';
import NOTICE_FI from '@react/storefront-notice/i18n/fi.json';
import VIEW_BG from '@react/view/i18n/bg.json';
import VIEW_ES from '@react/view/i18n/es.json';
import VIEW_PT from '@react/view/i18n/pt.json';
import VIEW_DE from '@react/view/i18n/de.json';
import VIEW_FR from '@react/view/i18n/fr.json';
import VIEW_IT from '@react/view/i18n/it.json';
import VIEW_NL from '@react/view/i18n/nl.json';
import VIEW_PL from '@react/view/i18n/pl.json';
import VIEW_SV from '@react/view/i18n/sv.json';
import VIEW_DA from '@react/view/i18n/da.json';
import VIEW_NB from '@react/view/i18n/nb.json';
import VIEW_FI from '@react/view/i18n/fi.json';

/**
 * Every language of the framework's own visitor copy except English, which each feature registers
 * itself (`AuthTranslations`, `AccountTranslations`, …) as the fallback every key resolves to.
 *
 * Kept apart so the storefront runtime bundle carries no language a page does not show: each language is
 * ~24 KB of the bundle, and shipping all of them to every visitor of every site was +34 KB gzip. The
 * server render, the console and any surface that imports this module get every language; a storefront
 * document carries only its own (`forLocale`), and the runtime registers that one before hydrating.
 *
 * A new language is one more JSON file per feature and one more entry in `PACKS`.
 */
export class FrameworkLocalePacks {
  private static readonly PACKS: Record<string, Record<string, unknown>[]> = {
    bg: [ACCOUNT_BG, AUTH_BG, CONTROLS_BG, FILES_BG, NOTICE_BG, VIEW_BG],
    es: [ACCOUNT_ES, AUTH_ES, CONTROLS_ES, FILES_ES, NOTICE_ES, VIEW_ES],
    pt: [ACCOUNT_PT, AUTH_PT, CONTROLS_PT, FILES_PT, NOTICE_PT, VIEW_PT],
    de: [ACCOUNT_DE, AUTH_DE, CONTROLS_DE, FILES_DE, NOTICE_DE, VIEW_DE],
    fr: [ACCOUNT_FR, AUTH_FR, CONTROLS_FR, FILES_FR, NOTICE_FR, VIEW_FR],
    it: [ACCOUNT_IT, AUTH_IT, CONTROLS_IT, FILES_IT, NOTICE_IT, VIEW_IT],
    nl: [ACCOUNT_NL, AUTH_NL, CONTROLS_NL, FILES_NL, NOTICE_NL, VIEW_NL],
    pl: [ACCOUNT_PL, AUTH_PL, CONTROLS_PL, FILES_PL, NOTICE_PL, VIEW_PL],
    sv: [ACCOUNT_SV, AUTH_SV, CONTROLS_SV, FILES_SV, NOTICE_SV, VIEW_SV],
    da: [ACCOUNT_DA, AUTH_DA, CONTROLS_DA, FILES_DA, NOTICE_DA, VIEW_DA],
    nb: [ACCOUNT_NB, AUTH_NB, CONTROLS_NB, FILES_NB, NOTICE_NB, VIEW_NB],
    fi: [ACCOUNT_FI, AUTH_FI, CONTROLS_FI, FILES_FI, NOTICE_FI, VIEW_FI],
  };

  private static registered = false;

  /** Every non-English language into the framework registry and the bridge. Idempotent. */
  static register(): void {
    if (FrameworkLocalePacks.registered) return;
    const all = FrameworkLocalePacks.all();
    FrameworkTranslations.registerAll(all);
    ContextBridge.registerTranslations(all);
    FrameworkLocalePacks.registered = true;
  }

  /** One language's copy, every feature merged; empty for English and for a language with no pack. */
  static forLocale(locale: string): Record<string, unknown> {
    const key = FrameworkTranslations.normalizeLocale(locale || '');
    return Object.assign({}, ...(FrameworkLocalePacks.PACKS[key] || []));
  }

  private static all(): Record<string, Record<string, unknown>> {
    return Object.fromEntries(Object.keys(FrameworkLocalePacks.PACKS).map((locale) => [locale, FrameworkLocalePacks.forLocale(locale)]));
  }

  static {
    FrameworkLocalePacks.register();
  }
}
