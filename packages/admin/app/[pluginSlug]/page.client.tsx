import { ReactElement } from 'react';
import { Slot } from '@fromcode119/react';
import { CollectionListPage } from '@/components/collection/list/view/index.client';
import { AdminCollectionUtils } from '@/lib/collection-utils';
import { FulfilledThenable } from '@/lib/fulfilled-thenable';
import { PluginNotFound } from '@/components/plugins/view/plugin-not-found.client';
import { OpenPage } from '@/components/plugins/view/open-page.client';
import { PluginFirstPage } from '@/components/plugins/plugin-first-page';
import { Loader } from '@/components/ui/view/loader.client';
import { RouteParamsPage } from '@/components/view/route-params-page.client';
import { PluginMountErrorFallback } from '@/components/view/plugin-mount-error-fallback';
import { PluginRouteResolver } from '@/lib/plugin-route-resolver';
import { PluginScreensGate } from '@/components/view/plugin-screens-gate.client';
import { SiteScopeGate } from '@/components/view/site-scope-gate.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Root route for a plugin.
 * Defaults to showing the collection that matches the plugin slug (primary collection).
 */
export class PluginRootRoute extends RouteParamsPage<{ pluginSlug: string }> {
  /**
   * The params promise handed to `CollectionListPage`, created ONCE.
   *
   * It is consumed with React's `use()`, which suspends until the promise it was given settles. A promise
   * built inside `render()` is a NEW promise on every render attempt, so `use()` never sees the same one
   * resolve and the segment hangs on `loading.client.tsx` forever — which is what
   * a plugin root with no page slot but a same-named collection (`/forms`) did.
   */
  private collectionParams?: PromiseLike<{ pluginSlug: string; slug: string }>;

  protected routeResolved(route: { pluginSlug: string }): void {
    this.collectionParams = new FulfilledThenable({ pluginSlug: route.pluginSlug, slug: route.pluginSlug });
  }

  render(): ReactElement {
    const { collections, slots, plugins, menuItems, isReady } = this.runtime.plugins;

    if (!this.resolved || !isReady) {
      return (
        <div className="flex-1 flex items-center justify-center">
          <Loader label={AdminI18n.t('common.loading')} />
        </div>
      );
    }

    // The URL segment is not necessarily the slug — a manifest may declare its own menu path.
    const pluginSlug = PluginRouteResolver.resolveSlug(plugins as any, this.route.pluginSlug);

    // Check if plugin is active
    const isActive = plugins.some((p: any) => p.slug === pluginSlug);

    const collection = AdminCollectionUtils.resolveCollection(collections as any, pluginSlug, pluginSlug);
    const pageSlot = `admin.plugin.${pluginSlug}.page.${pluginSlug}`;
    const hasPageSlot = !!(slots?.[pageSlot] && slots[pageSlot].length > 0);

    if (!isActive) {
      return <SiteScopeGate what={`/${pluginSlug}`}><PluginNotFound pluginSlug={pluginSlug} /></SiteScopeGate>;
    }

    const firstPage = hasPageSlot || collection || slots?.[`admin.plugin.${pluginSlug}.content`]?.length ? '' : PluginFirstPage.of(menuItems as any, pluginSlug);
    const plugin = plugins.find((entry: any) => entry.slug === pluginSlug) as any;
    // Behind the gate: until the plugin's own screens have registered, it may still draw one here.
    if (firstPage) return <PluginScreensGate plugin={plugin}><OpenPage path={firstPage} /></PluginScreensGate>;

    if (hasPageSlot || !collection) {
      return (
        <Slot
          name={pageSlot}
          fallback={<Slot name={`admin.plugin.${pluginSlug}.content`} errorFallback={PluginMountErrorFallback.render} />}
          errorFallback={PluginMountErrorFallback.render}
        />
      );
    }

    return <PluginScreensGate plugin={plugin}><CollectionListPage params={this.collectionParams!} /></PluginScreensGate>;
  }
}
