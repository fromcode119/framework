import { ReactNode } from 'react';
import { FrameworkIcons } from '@fromcode119/react';
import { PureReactor, prop, state } from '@fromcode119/react-class-components';
import { PluginAssetLoaderService } from '@/app/services/plugin-asset-loader-service';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * A field whose component no plugin registered. A plugin registers its components when its own bundle
 * runs, a moment after the form is drawn: said before that, the warning flashed on every form that has
 * such a field. Until every bundle has run the field only keeps its place.
 */
export class MissingFieldComponent extends PureReactor {
  @prop declare name: string;
  @state private settled = false;

  /** Bundles are asked for after the first drawing; with none to wait for, the answer is final by then. */
  private static readonly ASKED_BY_MS = 1500;

  componentDidMount(): void {
    let timer: number | null = null;
    let alive = true;
    this.onUnmount(() => { alive = false; if (timer !== null) window.clearTimeout(timer); });
    const settle = () => { if (alive) this.settled = true; };
    if (PluginAssetLoaderService.areAllSettled()) { settle(); return; }
    timer = window.setTimeout(() => void PluginAssetLoaderService.whenAllSettled().then(settle), MissingFieldComponent.ASKED_BY_MS);
  }

  render(): ReactNode {
    if (!this.settled) return <div className="fc-field-waiting" aria-busy="true" />;
    return (
      <div className="p-4 rounded-xl fc-tone-warning-soft border fc-tone-warning-line fc-tone-warning text-xs font-medium tracking-wide flex items-center gap-2">
        <FrameworkIcons.Alert size={12} />
        {AdminI18n.t('collection.componentNotRegistered', { name: this.name })}
      </div>
    );
  }
}
