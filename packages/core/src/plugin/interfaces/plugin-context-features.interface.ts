import { IFeatureAudienceRecord } from '@core/features/interfaces/feature-audience-record.interface';

/**
 * The `context.features` surface of {@link PluginContext}: the features this plugin declares in its manifest.
 * Who sees each one is the site's choice (Settings → Who sees what). A route, a storefront component, a default
 * page or a block that names its feature is gated by the platform and asks nothing here.
 */
export interface IPluginContextFeatures {
  /** Whether this person sees the plugin's feature `key` on this site; without a person, whether everyone does. */
  isOpen(key: string, userId?: number | string | null): Promise<boolean>;

  /**
   * Hands over a choice the plugin used to keep itself, on a site where nobody has chosen yet. Returns whether it
   * was taken: a choice already made here always stands, so calling it again changes nothing.
   */
  startWith(key: string, audience: IFeatureAudienceRecord): Promise<boolean>;
}
