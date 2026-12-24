import { SettingScope } from '@core/settings/enums/setting-scope.enum';
import { SystemConstants } from '@core/constants/system.constants';

/** Platform → Sources, part of `SystemSettingDescriptors.ALL`; split out only for size. */
export class SourcesSettingDescriptors {
  static readonly ALL = {
    [SystemConstants.META_KEY.SOURCES_WORKSPACE_ROOT]: { scope: SettingScope.PLATFORM, writable: true, exposed: true },
    // A CREDENTIAL, like the Cloudflare token: written only through the Sources module's own
    // route (encrypted), never through the generic settings PUT and never read back.
    [SystemConstants.META_KEY.SOURCES_SHARED_GIT_TOKEN]: { scope: SettingScope.PLATFORM, writable: false, exposed: false },
    [SystemConstants.META_KEY.SOURCES_BUILD_UNVERIFIED_COMMITS]: { scope: SettingScope.PLATFORM, writable: true, exposed: true },
    [SystemConstants.META_KEY.SOURCES_KEEP_BUILDS]: { scope: SettingScope.PLATFORM, writable: true, exposed: true, seed: { value: '3', description: "Built versions of each extension Sources keeps.", group: "Settings" } },
    [SystemConstants.META_KEY.SOURCES_CHECK_INTERVAL_MINUTES]: { scope: SettingScope.PLATFORM, writable: true, exposed: true, seed: { value: '15', description: "Minutes between Sources checks for new commits; 0 turns them off.", group: "Settings" } },
  };
}
