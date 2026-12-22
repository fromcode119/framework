import { SystemConstants } from '@core/constants/system.constants';
import { SignupEmailSettingDescriptors } from '@core/settings/signup-email-setting-descriptors';

/**
 * The settings that say WHO a site is: its names, its email logo and its sign-up email copy.
 *
 * A site that left one empty has none. The platform's row is another owner's identity, not a default:
 * a deployment that became a platform keeps its first site's name in the platform's rows, and every
 * later site signed its console and its emails with that name.
 */
export class SiteIdentitySettings {
  private static readonly KEYS: ReadonlySet<string> = new Set<string>([
    SystemConstants.META_KEY.PLATFORM_NAME,
    SystemConstants.META_KEY.SITE_NAME,
    SystemConstants.META_KEY.EMAIL_LOGO,
    ...Object.keys(SignupEmailSettingDescriptors.ALL),
  ]);

  static owns(key: string): boolean {
    return SiteIdentitySettings.KEYS.has(key);
  }
}
