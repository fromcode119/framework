import { FrameworkTranslations } from '@fromcode119/react/i18n/framework-translations';
import { AdminDictionary } from '@/lib/i18n/admin-dictionary';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The console's own words that an extension's screen needs too.
 *
 * `/system/i18n` carries extensions' dictionaries only, so a screen reporting on the platform's own
 * personal data had no word for it but the declared English one. It reads these as
 * `FrameworkTranslations.t('personalData.datasets.<key>')`, and the platform's name as `personalData.platform`.
 */
export class AdminSharedWords {
  /** Called once the console speaks `locale`. */
  static share(locale: string): void {
    const personalData = AdminDictionary.section(locale, 'settings.personalData');
    if (!personalData) return;
    FrameworkTranslations.register(locale, { personalData: { ...personalData, platform: AdminI18n.t('settings.integrations.ownerPlatform') } });
  }
}
