import { SettingScope } from '@core/settings/enums/setting-scope.enum';
import { SystemConstants } from '@core/constants/system.constants';

/**
 * The site's brand files of {@link SystemSettingDescriptors} — Settings → General. Each holds what the
 * media picker hands back (`MediaPickerAsset`). SITE-scoped: every site picks its own.
 *
 * Neither is seeded. A blank email logo means no logo — the email says nothing it was not given. A blank
 * site icon means the active theme's own icon, then the platform's mark, and the admin names which
 * (`SiteIconResolver`).
 */
export class SiteBrandSettingDescriptors {
  static readonly ALL = {
    [SystemConstants.META_KEY.EMAIL_LOGO]: { scope: SettingScope.SITE, writable: true, exposed: true },
    [SystemConstants.META_KEY.SITE_ICON]: { scope: SettingScope.SITE, writable: true, exposed: true },
    [SystemConstants.META_KEY.SIGNUP_PAGE_LOGO]: { scope: SettingScope.SITE, writable: true, exposed: true },
    [SystemConstants.META_KEY.SIGNUP_PAGE_IMAGES]: { scope: SettingScope.SITE, writable: true, exposed: true },
    // Written by the bounce-reading job, not by a form; read by the Emails page through its own route.
    [SystemConstants.META_KEY.EMAIL_BOUNCE_CURSOR]: { scope: SettingScope.SITE, writable: false, exposed: false },
    // Written by the email retry job, not by a form.
    [SystemConstants.META_KEY.EMAIL_LIMIT_WARNED_AT]: { scope: SettingScope.SITE, writable: false, exposed: false },
    // Who the site's mail is From on the platform's server; the platform's to grant, like the fallback switch.
    [SystemConstants.META_KEY.EMAIL_PLATFORM_FROM]: { scope: SettingScope.SITE, writable: true, exposed: true, platformAdminWrites: true },
  };
}
