import { ContextBridge } from '@react/context-bridge';
import { FrameworkTranslations } from '@react/i18n/framework-translations';
import EN from '@react/auth/i18n/en.json';

/**
 * Registers the framework-default AuthShell copy (sign in, register, forgot and reset password), so the
 * shell speaks the site's language on an install whose theme ships no auth words of its own — the same
 * arrangement as `AccountTranslations`. Without it the framework `/login` rendered English on a
 * Bulgarian shop. A theme that registers the same keys still wins. English is built in; every other language is in `FrameworkLocalePacks`.
 *
 * Registered when this module is EVALUATED, never from a `render()` — see `AccountTranslations` for why.
 */
export class AuthTranslations {
  private static registered = false;

  static register(): void {
    if (AuthTranslations.registered) return;
    FrameworkTranslations.registerAll({ en: EN as any });
    ContextBridge.registerTranslations({ en: EN });
    AuthTranslations.registered = true;
  }

  static {
    AuthTranslations.register();
  }
}
