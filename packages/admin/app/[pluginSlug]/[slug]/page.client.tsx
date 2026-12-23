import { ThemeMode } from '@fromcode119/core/client';
import { ReactElement } from 'react';
import { Slot } from '@fromcode119/react';
import { CollectionListPage } from '@/components/collection/list/view/index.client';
import { AdminCollectionUtils } from '@/lib/collection-utils';
import { CollectionNotFound } from '@/components/collection/view/collection-not-found.client';
import { PluginNotFound } from '@/components/plugins/view/plugin-not-found.client';
import { Loader } from '@/components/ui/view/loader.client';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { RouteParamsPage } from '@/components/view/route-params-page.client';
import { PluginMountErrorFallback } from '@/components/view/plugin-mount-error-fallback';
import { PluginScreensGate } from '@/components/view/plugin-screens-gate.client';
import { SiteScopeGate } from '@/components/view/site-scope-gate.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

export class CollectionListRoute extends RouteParamsPage<{ pluginSlug: string; slug: string }> {
  private prevShouldRedirect = false;

  protected routeResolved(): void {
    this.maybeRedirect();
  }

  componentDidUpdate(): void {
    this.maybeRedirect();
  }

  private maybeRedirect(): void {
    const ownerRoute = this.ownerRoute;
    if (ownerRoute) {
      this.router.replace(ownerRoute);
      return;
    }
    const shouldRedirect = this.shouldRedirectToPluginSettings;
    if (shouldRedirect && !this.prevShouldRedirect) {
      this.router.replace(AdminConstants.ROUTES.PLUGINS.SETTINGS_TAB(this.route.pluginSlug));
    }
    this.prevShouldRedirect = shouldRedirect;
  }

  private get resolvedPageSlot(): string | null {
    const { slots } = this.runtime.plugins;
    const pluginSlug = this.route.pluginSlug;
    const slug = this.route.slug;
    // Plugins register sub-page slots as `admin.plugin.<plugin>.<slug>` (the simple convention).
    // The verbose `…page.<plugin>.<slug>` form is also accepted for backward compatibility.
    const verbosePageSlot = `admin.plugin.${pluginSlug}.page.${pluginSlug}.${slug}`;
    const directPageSlot = `admin.plugin.${pluginSlug}.${slug}`;
    return (slots?.[verbosePageSlot] && slots[verbosePageSlot].length > 0)
      ? verbosePageSlot
      : (slots?.[directPageSlot] && slots[directPageSlot].length > 0)
        ? directPageSlot
        : null;
  }

  private get shouldRedirectToPluginSettings(): boolean {
    const { isReady, plugins } = this.runtime.plugins;
    const pluginSlug = this.route.pluginSlug;
    const slug = this.route.slug;
    if (!this.resolved) return false;
    const collection = AdminCollectionUtils.resolveCollection(this.collectionsList as any, pluginSlug, slug);
    const activePlugin = plugins.find((plugin: any) => plugin.slug === pluginSlug);
    const verbosePageSlot = `admin.plugin.${pluginSlug}.page.${pluginSlug}.${slug}`;
    const directPageSlot = `admin.plugin.${pluginSlug}.${slug}`;
    const hasPageSlot = !!this.resolvedPageSlot;
    const hasDeclaredPageSlot = Boolean(activePlugin?.admin?.slots?.some(
      (entry: any) => entry?.slot === verbosePageSlot || entry?.slot === directPageSlot,
    ));
    return isReady && !hasPageSlot && !hasDeclaredPageSlot && !collection && slug === 'settings';
  }

  /** A plugin collection reached through the global `/collections/<slug>` form moves to its plugin's route. */
  private get ownerRoute(): string | null {
    if (!this.resolved || !this.runtime.plugins.isReady) return null;
    return AdminCollectionUtils.ownerRoute(this.collectionsList as any, this.route.pluginSlug, this.route.slug);
  }

  private get collectionsList(): any[] {
    return this.runtime.plugins.collections as any;
  }

  render(): ReactElement {
    const { isReady, plugins } = this.runtime.plugins;
    const pluginSlug = this.route.pluginSlug;
    const slug = this.route.slug;

    if (!this.resolved || !isReady) {
      return (
        <div className="flex-1 flex items-center justify-center">
          <Loader label={AdminI18n.t('common.loading')} />
        </div>
      );
    }

    if (this.ownerRoute) {
      return (
        <div className="flex-1 flex items-center justify-center">
          <Loader />
        </div>
      );
    }

    const isGlobalRoute = pluginSlug.toLowerCase() === AdminCollectionUtils.GLOBAL_ROUTE;
    const isActive = isGlobalRoute || plugins.some((p: any) => p.slug === pluginSlug);
    if (!isActive) {
      return <SiteScopeGate what={`/${pluginSlug}/${slug}`}><PluginNotFound pluginSlug={pluginSlug} /></SiteScopeGate>;
    }

    const resolvedPageSlot = this.resolvedPageSlot;
    const hasPageSlot = !!resolvedPageSlot;

    if (hasPageSlot && resolvedPageSlot) {
      return (
        <Slot
          name={resolvedPageSlot}
          fallback={<Slot name={`admin.plugin.${pluginSlug}.content`} errorFallback={PluginMountErrorFallback.render} />}
          errorFallback={PluginMountErrorFallback.render}
        />
      );
    }

    const activePlugin = plugins.find((plugin: any) => plugin.slug === pluginSlug);
    const verbosePageSlot = `admin.plugin.${pluginSlug}.page.${pluginSlug}.${slug}`;
    const directPageSlot = `admin.plugin.${pluginSlug}.${slug}`;
    const hasDeclaredPageSlot = Boolean(activePlugin?.admin?.slots?.some(
      (entry: any) => entry?.slot === verbosePageSlot || entry?.slot === directPageSlot,
    ));

    // Manifest declares the slot but the plugin bundle hasn't finished registering its
    // components yet. Show a spinner instead of flashing CollectionNotFound.
    if (hasDeclaredPageSlot) {
      return (
        <div className="flex-1 flex items-center justify-center">
          <Loader />
        </div>
      );
    }

    const collection = AdminCollectionUtils.resolveCollection(this.collectionsList as any, pluginSlug, slug);
    if (!collection) {
      if (this.shouldRedirectToPluginSettings) {
        return (
          <div className="flex h-[60vh] items-center justify-center">
            <span className="fc-loader__ring fc-loader__ring--page" aria-hidden="true" />
          </div>
        );
      }
      return (
        <PluginScreensGate plugin={activePlugin as any}>
          <SiteScopeGate what={`/${pluginSlug}/${slug}`}><CollectionNotFound theme={this.theme === ThemeMode.DARK ? 'dark' : 'light'} slug={slug} pluginSlug={pluginSlug} /></SiteScopeGate>
        </PluginScreensGate>
      );
    }

    return <CollectionListPage params={this.params} />;
  }
}
