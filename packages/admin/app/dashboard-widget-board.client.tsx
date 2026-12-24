import { Hint } from '@/components/ui/view/hint.client';
import { PointerEvent, ReactElement, ReactNode } from 'react';
import { prop, state } from '@fromcode119/react-class-components';
import { DashboardWidgetSize } from '@fromcode119/core/client';
import { FrameworkIcons } from '@fromcode119/react';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { Button } from '@/components/ui/view/button.client';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { DashboardLayout } from '@/lib/dashboard/dashboard-layout';
import { DashboardLayoutStore } from '@/lib/dashboard/dashboard-layout-store';
import { DashboardPluginWidgets } from '@/lib/dashboard/dashboard-plugin-widgets';
import { DashboardPointerDrag } from '@/lib/dashboard/dashboard-pointer-drag';
import { PluginAssetLoaderService } from '@/app/services/plugin-asset-loader-service';
import { DashboardWidgetFrame } from '@/app/dashboard-widget-frame.client';
import { DashboardWidgetPicker } from '@/app/dashboard-widget-picker.client';
import { IDashboardLayoutEntry } from '@/lib/dashboard/interfaces/dashboard-layout-entry.interface';
import { IDashboardWidgetDefinition } from '@/lib/dashboard/interfaces/dashboard-widget-definition.interface';

/**
 * The dashboard's widgets, arranged by the person looking at it.
 *
 * The console's own panels and every widget an active plugin declares are offered alike. Each person
 * keeps their own arrangement (saved to their UI preferences on every change); someone who has never
 * arranged theirs sees each widget's default. Nothing here is fixed in place: every widget can be moved,
 * resized or removed, and put back from "Add widget".
 */
export class DashboardWidgetBoard extends AdminComponent {
  @prop declare systemWidgets: IDashboardWidgetDefinition[];

  @state private saved: IDashboardLayoutEntry[] | null = null;
  @state private loaded = false;
  @state private editing = false;
  @state private dragKey = '';
  @state private overKey = '';
  @state private saveFailed = false;
  /** Widgets showing only their empty state, by key — named on one line instead of a card each. */
  @state private quiet: Record<string, boolean> = {};

  private mounted = false;
  /** The layout a drag reorders — the one on screen when it started. */
  private dragLayout: IDashboardLayoutEntry[] = [];
  private readonly drag = new DashboardPointerDrag(
    (dragKey, overKey) => { if (this.mounted) { this.dragKey = dragKey; this.overKey = overKey; } },
    (dragKey, overKey) => this.commit(DashboardLayout.move(this.dragLayout, dragKey, overKey)),
  );

  async componentDidMount(): Promise<void> {
    this.mounted = true;
    const saved = await DashboardLayoutStore.load().catch(() => null);
    if (!this.mounted) return;
    this.saved = saved;
    this.loaded = true;
  }

  componentDidUpdate(): void {
    this.watchPluginEntries();
  }

  /** The plugins whose bundle this board still waits for: one that fails registers nothing, so nothing else redraws the card that then says so. */
  private readonly watched = new Set<string>();

  private watchPluginEntries(): void {
    for (const plugin of this.runtime.plugins?.plugins ?? []) {
      const entry = String(plugin?.ui?.entryUrl || '');
      if (!entry || this.watched.has(entry)) continue;
      this.watched.add(entry);
      void PluginAssetLoaderService.whenSettled(plugin).then(() => { if (this.mounted) this.forceUpdate(); });
    }
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private get definitions(): IDashboardWidgetDefinition[] {
    const plugins = this.runtime.plugins;
    return [...(this.systemWidgets || []), ...DashboardPluginWidgets.definitions(plugins?.plugins ?? [], (plugin) => PluginAssetLoaderService.isSettled(plugin), this.auth.user)];
  }

  private get layout(): IDashboardLayoutEntry[] {
    return DashboardLayout.resolve(this.definitions, this.saved);
  }

  private commit(next: IDashboardLayoutEntry[]): void {
    this.saved = next;
    this.saveFailed = false;
    DashboardLayoutStore.save(next).catch(() => { if (this.mounted) this.saveFailed = true; });
  }

  private reset(): void {
    this.saved = null;
    this.saveFailed = false;
    DashboardLayoutStore.reset().catch(() => { if (this.mounted) this.saveFailed = true; });
  }

  render(): ReactElement {
    const definitions = this.definitions;
    const byKey = new Map(definitions.map((definition) => [definition.key, definition]));
    const layout = this.layout;
    return (
      <div className="fc-dashboard__board">
        {this.renderToolbar(layout, byKey)}
        {this.editing ? <DashboardWidgetPicker available={DashboardLayout.available(definitions, layout)} onAdd={(definition: IDashboardWidgetDefinition) => this.commit(DashboardLayout.add(layout, definition))} /> : null}
        {this.loaded && layout.length === 0 ? <p className="fc-dashboard__calm">{AdminI18n.t('dashboard.widgets.empty')}</p> : null}
        {this.allQuiet(layout) ? (
          <p className="fc-dashboard__calm">
            <FrameworkIcons.CheckCircle size={18} aria-hidden />
            <span>{AdminI18n.t('dashboard.widgets.quiet', { list: this.quietLabels(layout, byKey).join(' · ') })}</span>
          </p>
        ) : null}
        <div className={`fc-dashboard__grid grid grid-flow-row-dense grid-cols-1 items-start md:grid-cols-2 lg:grid-cols-3 ${this.editing ? '' : 'fc-dashboard__grid--packed'}`}>
          {this.loaded ? layout.map((entry, index) => this.renderWidget(entry, index, layout, byKey.get(entry.key)!)) : null}
        </div>
      </div>
    );
  }

  private renderWidget(entry: IDashboardLayoutEntry, index: number, layout: IDashboardLayoutEntry[], definition: IDashboardWidgetDefinition): ReactNode {
    return (
      <DashboardWidgetFrame
        key={entry.key}
        definition={definition}
        size={DashboardWidgetSize.resolve(entry.size)}
        editing={this.editing}
        dragging={this.dragKey === entry.key}
        isFirst={index === 0}
        isLast={index === layout.length - 1}
        onRemove={() => this.commit(DashboardLayout.remove(layout, entry.key))}
        onResize={(size: DashboardWidgetSize) => this.commit(DashboardLayout.resize(layout, entry.key, size))}
        onShift={(step: number) => this.commit(DashboardLayout.shift(layout, entry.key, step))}
        dropTarget={this.overKey === entry.key}
        quiet={Boolean(this.quiet[entry.key])}
        onQuietChange={(quiet: boolean) => { if (this.mounted && Boolean(this.quiet[entry.key]) !== quiet) this.quiet = { ...this.quiet, [entry.key]: quiet }; }}
        onPointerDown={(event: PointerEvent) => { this.dragLayout = layout; this.drag.start(entry.key, event); }}
      />
    );
  }

  /** Every widget on the board has nothing to show: one calm card says so, instead of a bare line over an empty page. */
  private allQuiet(layout: IDashboardLayoutEntry[]): boolean {
    return this.loaded && !this.editing && layout.length > 0 && layout.every((entry) => this.quiet[entry.key]);
  }

  /** The widgets with nothing to show, in the order they stand — the "nothing waiting" line names them. */
  private quietLabels(layout: IDashboardLayoutEntry[], byKey: Map<string, IDashboardWidgetDefinition>): string[] {
    return layout.filter((entry) => this.quiet[entry.key]).map((entry) => byKey.get(entry.key)?.label || '').filter(Boolean);
  }

  private renderToolbar(layout: IDashboardLayoutEntry[], byKey: Map<string, IDashboardWidgetDefinition>): ReactNode {
    const quiet = this.editing || this.allQuiet(layout) ? [] : this.quietLabels(layout, byKey);
    return (
      <div className="fc-dashboard__toolbar">
        {quiet.length ? <p className="fc-dashboard__quiet">{AdminI18n.t('dashboard.widgets.quiet', { list: quiet.join(' · ') })}</p> : null}
        {this.saveFailed ? <Hint variant="error" className="me-auto">{AdminI18n.t('dashboard.widgets.saveFailed')}</Hint> : null}
        {this.editing ? (
          <>
            <Hint className="me-auto">{AdminI18n.t('dashboard.widgets.editHint')}</Hint>
            <Button size={FieldSize.SM} variant={ButtonVariant.GHOST} onClick={() => this.reset()}>
              <FrameworkIcons.Refresh size={14} /> {AdminI18n.t('dashboard.widgets.reset')}
            </Button>
            <Button size={FieldSize.SM} variant={ButtonVariant.PRIMARY} onClick={() => { this.editing = false; }}>
              <FrameworkIcons.Check size={14} /> {AdminI18n.t('dashboard.widgets.done')}
            </Button>
          </>
        ) : (
          <Button size={FieldSize.SM} variant={ButtonVariant.SECONDARY} onClick={() => { this.editing = true; }}>
            <FrameworkIcons.LayoutDashboard size={14} /> {AdminI18n.t('dashboard.widgets.customize')}
          </Button>
        )}
      </div>
    );
  }
}
