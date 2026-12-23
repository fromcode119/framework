import { Platform } from '@fromcode119/react-class-components';
import { RuntimeRegistryAccess, TimeFormat, TimeFormatUtils } from '@fromcode119/core/client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The site's clock: which hour cycle its times are written in, and the language "follow the
 * language" follows. Read off the runtime bridge's settings, where the admin shell keeps the site's
 * exposed settings (Settings → General → Time format, and the site's default language).
 */
export class SiteClock {
  /**
   * `h12` / `h23` from the site's Time format setting and default language. While it follows the language, a
   * console read in a language that writes 24-hour times stays on 24: Bulgarian on an English site read
   * "12:49 ч. pm". A clock fixed in Settings is kept whatever the console's language.
   */
  static hourCycle(): Intl.DateTimeFormatOptions['hourCycle'] {
    const format = SiteClock.settings()?.time_format;
    const cycle = TimeFormatUtils.hourCycle(format, SiteClock.siteLanguage());
    const followsLanguage = TimeFormat.resolve(format) === TimeFormat.LOCALE;
    const reader = String(AdminI18n.locale || '').trim();
    if (followsLanguage && reader && !TimeFormatUtils.languageUses12Hour(reader)) return 'h23';
    return cycle;
  }

  /** The site's default language — what "follow the language" follows. */
  static siteLanguage(): string {
    const settings = SiteClock.settings();
    return String(settings?.frontend_default_locale || settings?.default_locale || '');
  }

  private static settings(): Record<string, any> | null {
    if (!Platform.isBrowser) return null;
    const bridge = RuntimeRegistryAccess.get(RuntimeRegistryAccess.KEYS.REACT_BRIDGE);
    return bridge?.settings || bridge?.getState?.()?.settings || null;
  }
}
