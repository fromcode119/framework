import { ReactElement } from 'react';
import { Slot } from '@fromcode119/react';
import { Loader } from '@/components/ui/view/loader.client';
import { RouteParamsPage } from '@/components/view/route-params-page.client';
import { PluginMountErrorFallback } from '@/components/view/plugin-mount-error-fallback';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { Alert } from '@/components/ui/view/alert.client';

/**
 * Nested entity page — e.g. /<plugin>/<collection>/3/<sub-collection>.
 * Resolves to slot `admin.plugin.<plugin>.page.<plugin>.<slug>.<subSlug>` with `id`
 * passed as a prop.
 *
 * IMPORTANT: this ALWAYS renders the `<Slot>` (with a Loader fallback) instead of
 * returning a standalone `<Loader>` while `!isReady` and then swapping to `<Slot>`.
 * That swap changed the root element type (div → Slot), so React tore down the loader
 * subtree and mounted the slot child FRESH the moment `isReady` flipped true — a visible
 * flash on every nested plugin page. Keeping the Slot as the stable root (keyed by slot
 * name) mounts the page exactly once. (The standard collection route never flashed for
 * the same reason — it never swapped its root.)
 */
export class NestedEntityRoute extends RouteParamsPage<{ pluginSlug: string; slug: string; id: string; subSlug: string }> {
  private get slotName(): string {
    return `admin.plugin.${this.route.pluginSlug}.page.${this.route.pluginSlug}.${this.route.slug}.${this.route.subSlug}`;
  }

  private get hasSlot(): boolean {
    const { slots } = this.runtime.plugins;
    const slotName = this.slotName;
    return !!(slots?.[slotName] && slots[slotName].length > 0);
  }

  private get hasDeclaredSlot(): boolean {
    const { plugins } = this.runtime.plugins;
    const activePlugin = plugins.find((p: any) => p.slug === this.route.pluginSlug);
    const slotName = this.slotName;
    return Boolean(
      activePlugin?.admin?.slots?.some((entry: any) => entry?.slot === slotName),
    );
  }

  render(): ReactElement {
    const { isReady } = this.runtime.plugins;
    const loader = <div className="flex-1 flex items-center justify-center"><Loader /></div>;

    if (!this.resolved) return loader;

    const slotName = this.slotName;

    // Only once the registry is ready AND the slot is genuinely absent do we show the
    // "not registered" notice. While loading, the Slot below renders its Loader fallback.
    if (isReady && !this.hasSlot && !this.hasDeclaredSlot) {
      return (
        <div className="p-8">
          <Alert tone="warning">{AdminI18n.t('plugins.list.noSlot', { slot: slotName })}</Alert>
        </div>
      );
    }

    return (
      <Slot
        key={slotName}
        name={slotName}
        // `theme`: a nested plugin page renders framework components that take the admin's mode as a
        // prop (RecordsHub on the customer and partner hubs); without it they stayed light on a dark admin.
        props={{ id: this.route.id, pluginSlug: this.route.pluginSlug, entitySlug: this.route.slug, subSlug: this.route.subSlug, theme: this.theme.value }}
        fallback={loader}
        errorFallback={PluginMountErrorFallback.render}
      />
    );
  }
}
