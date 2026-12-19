import { ContextBridge } from '@react/context-bridge';
import { FrameworkTranslations } from '@react/i18n/framework-translations';
import ACCOUNT_BG from '@react/account/i18n/bg.json';
import ACCOUNT_ES from '@react/account/i18n/es.json';
import ACCOUNT_PT from '@react/account/i18n/pt.json';
import ACCOUNT_DE from '@react/account/i18n/de.json';
import ACCOUNT_FR from '@react/account/i18n/fr.json';
import ACCOUNT_IT from '@react/account/i18n/it.json';
import AUTH_BG from '@react/auth/i18n/bg.json';
import AUTH_ES from '@react/auth/i18n/es.json';
import AUTH_PT from '@react/auth/i18n/pt.json';
import AUTH_DE from '@react/auth/i18n/de.json';
import AUTH_FR from '@react/auth/i18n/fr.json';
import AUTH_IT from '@react/auth/i18n/it.json';
import FILES_BG from '@react/files/i18n/bg.json';
import FILES_ES from '@react/files/i18n/es.json';
import FILES_PT from '@react/files/i18n/pt.json';
import FILES_DE from '@react/files/i18n/de.json';
import FILES_FR from '@react/files/i18n/fr.json';
import FILES_IT from '@react/files/i18n/it.json';
import NOTICE_BG from '@react/storefront-notice/i18n/bg.json';
import NOTICE_ES from '@react/storefront-notice/i18n/es.json';
import NOTICE_PT from '@react/storefront-notice/i18n/pt.json';
import NOTICE_DE from '@react/storefront-notice/i18n/de.json';
import NOTICE_FR from '@react/storefront-notice/i18n/fr.json';
import NOTICE_IT from '@react/storefront-notice/i18n/it.json';
import VIEW_BG from '@react/view/i18n/bg.json';
import VIEW_ES from '@react/view/i18n/es.json';
import VIEW_PT from '@react/view/i18n/pt.json';
import VIEW_DE from '@react/view/i18n/de.json';
import VIEW_FR from '@react/view/i18n/fr.json';
import VIEW_IT from '@react/view/i18n/it.json';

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
    bg: [ACCOUNT_BG, AUTH_BG, FILES_BG, NOTICE_BG, VIEW_BG],
    es: [ACCOUNT_ES, AUTH_ES, FILES_ES, NOTICE_ES, VIEW_ES],
    pt: [ACCOUNT_PT, AUTH_PT, FILES_PT, NOTICE_PT, VIEW_PT],
    de: [ACCOUNT_DE, AUTH_DE, FILES_DE, NOTICE_DE, VIEW_DE],
    fr: [ACCOUNT_FR, AUTH_FR, FILES_FR, NOTICE_FR, VIEW_FR],
    it: [ACCOUNT_IT, AUTH_IT, FILES_IT, NOTICE_IT, VIEW_IT],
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
