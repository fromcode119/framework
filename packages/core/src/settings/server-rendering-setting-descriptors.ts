import { SettingScope } from '@core/settings/enums/setting-scope.enum';
import { SystemConstants } from '@core/constants/system.constants';

/**
 * Which renderer draws a site's pages on the server, part of {@link SystemSettingDescriptors} — Settings →
 * General. SITE-scoped: one site at a time moves to the native renderer, checked on its own pages first.
 */
export class ServerRenderingSettingDescriptors {
  static readonly ALL = {
    [SystemConstants.META_KEY.SSR_RENDERER]: {
      scope: SettingScope.SITE, writable: true, exposed: true,
      seed: { value: SystemConstants.SSR_RENDERER_DEFAULT, description: "Which renderer draws this site's pages on the server: native (Node only as the fallback), node, or compare (node, checked against the native renderer).", group: "General" },
    },
  };
}
