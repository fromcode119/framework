import { FrameworkTranslations } from '@fromcode119/react/i18n/framework-translations';
import { AdminDictionary } from '@/lib/i18n/admin-dictionary';

/**
 * The console's own words that an extension's screen needs too.
 *
 * `/system/i18n` carries extensions' dictionaries only, so a screen reporting on the platform's own
 * personal data had no word for it but the declared English one. It reads these as
 * `FrameworkTranslations.t('personalData.datasets.<key>')`.
 */
export class AdminSharedWords {
  static share(locale: string): void {
    const personalData = AdminDictionary.section(locale, 'settings.personalData');
    if (personalData) FrameworkTranslations.register(locale, { personalData });
  }
}
