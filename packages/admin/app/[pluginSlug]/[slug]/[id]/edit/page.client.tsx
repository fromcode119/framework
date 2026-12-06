import { ReactElement } from 'react';
import { Slot } from '@fromcode119/react';
import { CollectionEditPage } from '@/components/collection/view/collection-edit-page.client';
import { Loader } from '@/components/ui/view/loader.client';
import { RouteParamsPage } from '@/components/view/route-params-page.client';
import { PluginMountErrorFallback } from '@/components/view/plugin-mount-error-fallback';

export class CollectionEditSubRoute extends RouteParamsPage<{ pluginSlug: string; slug: string; id: string }> {
  private get editSlot(): string {
    return `admin.plugin.${this.route.pluginSlug}.page.${this.route.pluginSlug}.${this.route.slug}.edit`;
  }

  render(): ReactElement {
    const { slots, plugins, isReady } = this.runtime.plugins;
    const pluginSlug = this.route.pluginSlug;
    const slug = this.route.slug;
    const id = this.route.id;

    const editSlot = this.editSlot;
    const activePlugin = plugins.find((p: any) => p.slug === pluginSlug);
    const hasEditSlot = !!(slots?.[editSlot] && slots[editSlot].length > 0);
    const hasDeclaredEditSlot = Boolean(
      activePlugin?.admin?.slots?.some((entry: any) => entry?.slot === editSlot),
    );

    if (!this.resolved || !isReady) {
      return <div className="flex-1 flex items-center justify-center"><Loader /></div>;
    }

    if (hasEditSlot) {
      return <Slot name={editSlot} props={{ id, pluginSlug, entitySlug: slug }} errorFallback={PluginMountErrorFallback.render} />;
    }

    // Manifest declares the slot but the bundle hasn't yet registered its component.
    if (hasDeclaredEditSlot) {
      return <div className="flex-1 flex items-center justify-center"><Loader /></div>;
    }

    return <CollectionEditPage params={this.params} />;
  }
}
