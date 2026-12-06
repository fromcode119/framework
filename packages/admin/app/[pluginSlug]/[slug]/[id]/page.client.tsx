import { ReactElement } from 'react';
import { Slot } from '@fromcode119/react';
import { CollectionEditPage } from '@/components/collection/view/collection-edit-page.client';
import { Loader } from '@/components/ui/view/loader.client';
import { RouteParamsPage } from '@/components/view/route-params-page.client';
import { PluginMountErrorFallback } from '@/components/view/plugin-mount-error-fallback';
import { AdminCollectionUtils } from '@/lib/collection-utils';

export class CollectionEditRoute extends RouteParamsPage<{ pluginSlug: string; slug: string; id: string }> {
  protected routeResolved(): void {
    this.maybeRedirect();
  }

  componentDidUpdate(): void {
    this.maybeRedirect();
  }

  /**
   * A plugin record reached through the global `/collections/<slug>/<id>` form moves to its plugin's
   * route, so the plugin's own detail page is used and the page's back-link has somewhere to go.
   */
  private get ownerRoute(): string | null {
    if (!this.resolved || !this.runtime.plugins.isReady) return null;
    const route = AdminCollectionUtils.ownerRoute(this.runtime.plugins.collections as any, this.route.pluginSlug, this.route.slug);
    return route ? `${route}/${this.route.id}` : null;
  }

  private maybeRedirect(): void {
    const ownerRoute = this.ownerRoute;
    if (ownerRoute) this.router.replace(ownerRoute);
  }

  private get detailSlot(): string {
    return `admin.plugin.${this.route.pluginSlug}.page.${this.route.pluginSlug}.${this.route.slug}.detail`;
  }

  private get hasDetailSlot(): boolean {
    const { slots } = this.runtime.plugins;
    const detailSlot = this.detailSlot;
    return !!(slots?.[detailSlot] && slots[detailSlot].length > 0);
  }

  private get hasDeclaredDetailSlot(): boolean {
    const { plugins } = this.runtime.plugins;
    const activePlugin = plugins.find((p: any) => p.slug === this.route.pluginSlug);
    return Boolean(
      activePlugin?.admin?.slots?.some((entry: any) => entry?.slot === this.detailSlot),
    );
  }

  render(): ReactElement {
    const { isReady } = this.runtime.plugins;

    if (!this.resolved || !isReady || this.ownerRoute) {
      return <div className="flex-1 flex items-center justify-center"><Loader /></div>;
    }

    if (this.hasDetailSlot) {
      return <Slot name={this.detailSlot} props={{ id: this.route.id, pluginSlug: this.route.pluginSlug, entitySlug: this.route.slug }} errorFallback={PluginMountErrorFallback.render} />;
    }

    // Manifest declares the slot but the bundle hasn't yet registered its component.
    if (this.hasDeclaredDetailSlot) {
      return <div className="flex-1 flex items-center justify-center"><Loader /></div>;
    }

    return <CollectionEditPage params={this.params} />;
  }
}
