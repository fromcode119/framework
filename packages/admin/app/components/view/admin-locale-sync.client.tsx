import { ReactNode } from 'react';
import { Reactor } from '@fromcode119/react-class-components';
import { TranslationContext } from '@fromcode119/react';
import { ITranslationContextValue } from '@fromcode119/react';
import { AdminConsoleLanguage } from '@/lib/i18n/admin-console-language';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Makes the admin speak the reader's language: their own choice (account menu → Language), else
 * Settings → Localization → "Admin default locale".
 *
 * The root layout writes the console's DEFAULT language on `<html>`; it does not know who is reading.
 * Once somebody is signed in, this asks for the language of that person and switches both
 * the console's own copy (`AdminI18n`, which also sets the `lang` attribute) and the plugins' locale.
 *
 * Renders nothing. Runs once per person (`ClientLayout` keys it by the signed-in user); the localization settings page continues to own writes.
 */
export class AdminLocaleSync extends Reactor {
  static contextType = TranslationContext.Context;
  declare context: ITranslationContextValue;

  async componentDidMount(): Promise<void> {
    try {
      // The reader's own language first, then the site's default for anyone who has not chosen.
      const configured = (await AdminConsoleLanguage.current()).consoleLocale;
      if (!configured) return;
      // The console's own copy (AdminI18n) and the plugins' (the translation context) follow the same setting.
      AdminI18n.setLocale(configured);
      if (configured !== this.context?.locale) this.context?.setLocale?.(configured);
    } catch {
      // No settings (not signed in yet, API down) — keep the layout default rather than guessing.
    }
  }

  render(): ReactNode {
    return null;
  }
}
