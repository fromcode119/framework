import { FrameworkTranslations } from '@react/i18n/framework-translations';
import EN from '@react/storefront-notice/i18n/en.json';
import BG from '@react/storefront-notice/i18n/bg.json';
import ES from '@react/storefront-notice/i18n/es.json';
import PT from '@react/storefront-notice/i18n/pt.json';
import DE from '@react/storefront-notice/i18n/de.json';
import FR from '@react/storefront-notice/i18n/fr.json';
import IT from '@react/storefront-notice/i18n/it.json';

/** The notice bar's own words (its close button). Registered once, when the module is evaluated. */
export class StorefrontNoticeTranslations {
  private static registered = false;

  static register(): boolean {
    if (StorefrontNoticeTranslations.registered) return true;
    FrameworkTranslations.registerAll({ en: EN as any, bg: BG as any, es: ES as any, pt: PT as any, de: DE as any, fr: FR as any, it: IT as any }); // eslint-disable-line @typescript-eslint/no-explicit-any
    StorefrontNoticeTranslations.registered = true;
    return true;
  }
}
