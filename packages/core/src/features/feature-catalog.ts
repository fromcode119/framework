import { Feature } from '@core/features/feature';
import { FeatureOwnerKind } from '@core/features/enums/feature-owner-kind.enum';
import { IFeatureDeclaration } from '@core/features/interfaces/feature-declaration.interface';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';

/**
 * Every feature this site has, read from what runs here: the manifests of its active plugins, its theme's,
 * and the platform's own list. Nothing is registered anywhere else, so an extension that arrives brings its
 * features and one that leaves takes them away.
 */
export class FeatureCatalog {
  /** The platform's own features. */
  private static readonly PLATFORM: readonly IFeatureDeclaration[] = [];

  constructor(private readonly manager: Pick<IPluginManagerInterface, 'getPlugins' | 'themeManager'>) {}

  list(): Feature[] {
    const plugins = this.manager.getPlugins()
      .filter((plugin) => PluginState.resolve(plugin.state) === PluginState.ACTIVE && PluginTenantAccess.isVisibleForCurrentTenant(plugin))
      .flatMap(({ manifest }) => Feature.declaredBy(FeatureOwnerKind.PLUGIN, manifest.slug, manifest.name, manifest.features));
    const theme = this.manager.themeManager?.getActiveThemeManifest();
    return [
      ...Feature.declaredBy(FeatureOwnerKind.PLATFORM, 'platform', '', FeatureCatalog.PLATFORM),
      ...plugins,
      ...(theme ? Feature.declaredBy(FeatureOwnerKind.THEME, theme.slug, theme.name, theme.features) : []),
    ];
  }

  find(id: string): Feature | null {
    return this.list().find((feature) => feature.id === id) ?? null;
  }
}
