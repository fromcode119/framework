import { Feature } from '@core/features/feature';
import { FeatureAccess } from '@core/features/feature-access';
import { FeatureOwnerKind } from '@core/features/enums/feature-owner-kind.enum';
import { RouterFeatureGate } from '@core/features/router-feature-gate';
import { IApiAccessDescriptor } from '@core/plugin/context/interfaces/api-access-descriptor.interface';
import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';

/**
 * The gate in front of a plugin route that names a feature: whoever does not see the feature is told there is
 * nothing here. It stands before the anonymous cache, so a kept answer never reaches past it.
 */
export class FeatureRouteGate {
  /** A route may only name a feature its own manifest declares; a misspelt one fails where it is registered. */
  static assertDeclared(plugin: ILoadedPlugin, descriptor: IApiAccessDescriptor | undefined, path: string): void {
    const key = descriptor?.feature;
    if (!key) return;
    const id = Feature.idOf(FeatureOwnerKind.PLUGIN, plugin.manifest.slug, key);
    const declared = Feature.declaredBy(FeatureOwnerKind.PLUGIN, plugin.manifest.slug, plugin.manifest.name, plugin.manifest.features);
    if (!declared.some((feature) => feature.id === id)) {
      throw new Error(`Plugin "${plugin.manifest.slug}": route "${path}" names the feature "${key}", which its manifest does not declare.`);
    }
  }

  /** The routes inside a router the plugin hands over whole: each one that names a feature is bound to this plugin. */
  static bindRouters(plugin: ILoadedPlugin, manager: IPluginManagerInterface, handlers: unknown[], path: string): void {
    const access = new FeatureAccess(manager);
    const isOpen = (key: string, userId: unknown) => access.isOpen(Feature.idOf(FeatureOwnerKind.PLUGIN, plugin.manifest.slug, key), userId as number | undefined);
    for (const feature of handlers.flatMap((handler) => RouterFeatureGate.bind(handler, isOpen))) {
      FeatureRouteGate.assertDeclared(plugin, { feature } as IApiAccessDescriptor, path);
    }
  }

  /** `descriptor` is read per request: a newer process of the plugin may declare the mounted route differently. */
  static middleware(slug: string, manager: IPluginManagerInterface, descriptor: () => IApiAccessDescriptor | undefined) {
    const access = new FeatureAccess(manager);
    return async (req: any, res: any, next: any): Promise<void> => {
      try {
        const key = descriptor()?.feature;
        if (!key || await access.isOpen(Feature.idOf(FeatureOwnerKind.PLUGIN, slug, key), req.user?.id)) return next();
        RouterFeatureGate.refuse(res);
      } catch (error) {
        next(error);
      }
    };
  }
}
