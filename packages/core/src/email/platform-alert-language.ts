import { SystemConstants } from '@core/constants/system.constants';
import { PlatformSettingsService } from '@core/management/platform-settings-service';

/**
 * The language the platform writes to its administrators in: the console's own (Settings → Localization →
 * admin language), so a notice in the bell reads like the console around it. With none readable, English.
 */
export class PlatformAlertLanguage {
  static async resolve(): Promise<string> {
    const locale = await Promise.resolve(PlatformSettingsService.getSetting(SystemConstants.META_KEY.ADMIN_DEFAULT_LOCALE)).catch(() => null);
    return String(locale ?? '').trim() || 'en';
  }

  /** A moment as a person writes it, in UTC and saying so: alerts reach people in more than one time zone. */
  static moment(iso: string | undefined, locale: string): string {
    const at = new Date(String(iso ?? ''));
    if (Number.isNaN(at.getTime())) return '';
    return `${at.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC`;
  }
}
