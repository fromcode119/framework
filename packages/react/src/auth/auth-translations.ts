import { ContextBridge } from '@react/context-bridge';
import { FrameworkTranslations } from '@react/i18n/framework-translations';
import EN from '@react/auth/i18n/en.json';
import BG from '@react/auth/i18n/bg.json';
import ES from '@react/auth/i18n/es.json';
import PT from '@react/auth/i18n/pt.json';
import DE from '@react/auth/i18n/de.json';
import FR from '@react/auth/i18n/fr.json';
import IT from '@react/auth/i18n/it.json';

/**
 * Registers the framework-default AuthShell copy (sign in, register, forgot and reset password), so the
 * shell speaks the site's language on an install whose theme ships no auth words of its own — the same
 * arrangement as `AccountTranslations`. Without it the framework `/login` rendered English on a
 * Bulgarian shop. A theme that registers the same keys still wins; adding a language is one more file.
 *
 * Registered when this module is EVALUATED, never from a `render()` — see `AccountTranslations` for why.
 */
export class AuthTranslations {
  private static registered = false;

  static register(): void {
    if (AuthTranslations.registered) return;
    FrameworkTranslations.registerAll({ en: EN as any, bg: BG as any, es: ES as any, pt: PT as any, de: DE as any, fr: FR as any, it: IT as any });
    ContextBridge.registerTranslations({ en: EN, bg: BG, es: ES, pt: PT, de: DE, fr: FR, it: IT });
    AuthTranslations.registered = true;
  }

  static {
    AuthTranslations.register();
  }
}
