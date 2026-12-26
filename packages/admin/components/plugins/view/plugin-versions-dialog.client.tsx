import { ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Dialog } from '@/components/ui/view/dialog.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Badge } from '@/components/ui/view/badge.client';
import { BadgeVariant } from '@/components/ui/enums/badge-variant.enum';
import { AdminApi } from '@/lib/api';
import { AdminPluginConsentEndpoints } from '@/lib/constants/admin-plugin-consent-endpoints';
import { PluginInstallOperationService } from '@/lib/plugin-install-operation-service';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Choosing which version of an installed plugin runs: any version the marketplace offers, and any earlier
 * version this installation kept when it replaced the plugin — whether it came from the marketplace, an
 * uploaded zip or a build. Installing goes through the same path as every install, so a version that asks
 * for more than was approved waits for approval while the current one keeps running.
 */
export class PluginVersionsDialog extends AdminComponent {
  /** The plugin whose versions are shown; null keeps the dialog closed. */
  @prop declare slug: string | null;
  @prop declare name: string;
  @prop declare onClose: () => void;
  /** Called after any install attempt, so the list (version, waiting badge) is read again. */
  @prop declare onChanged: () => Promise<void> | void;

  @state data: { installed: string | null; marketplace: string[]; marketplaceError: string | null; kept: { version: string; savedAt: string }[] } | null = null;
  @state installing: string | null = null;
  @state error = '';

  async componentDidUpdate(previous: { slug: string | null }): Promise<void> {
    if (this.slug && this.slug !== previous.slug) await this.load();
  }

  private async load(): Promise<void> {
    this.data = null;
    this.error = '';
    try {
      this.data = await AdminApi.get(AdminPluginConsentEndpoints.versions(String(this.slug)));
    } catch (err: any) {
      this.error = String(err?.message || AdminI18n.t('plugins.versions.couldNotRead'));
    }
  }

  private async install(key: string, run: () => Promise<unknown>): Promise<void> {
    if (this.installing) return;
    this.installing = key;
    this.error = '';
    try {
      await run();
    } catch (err: any) {
      this.error = err?.data?.code === 'platform_updating' ? AdminI18n.t('plugins.installProgress.platformUpdating') : String(err?.message || AdminI18n.t('plugins.versions.couldNotInstall'));
    } finally {
      this.installing = null;
      await this.onChanged();
      await this.load();
    }
  }

  @bound
  private installFromMarketplace(version: string): void {
    const slug = String(this.slug);
    void this.install(`m:${version}`, async () => {
      const started = await PluginInstallOperationService.startMarketplaceInstall(slug, version);
      await PluginInstallOperationService.waitForCompletion(started.operationId, () => undefined);
    });
  }

  @bound
  private installKept(version: string): void {
    void this.install(`k:${version}`, () => AdminApi.post(AdminPluginConsentEndpoints.installKeptVersion(String(this.slug)), { version }));
  }

  private row(key: string, version: string, detail: string, onInstall: () => void): ReactNode {
    const current = version === this.data?.installed;
    return (
      <div key={key} className="flex items-center justify-between gap-3 py-2 fc-size-sm">
        <span className="flex items-center gap-2">
          <strong className="font-medium">v{version}</strong>
          {detail ? <span className="fc-tone-muted fc-size-xs">{detail}</span> : null}
          {current ? <Badge variant={BadgeVariant.SUCCESS}>{AdminI18n.t('plugins.versions.running')}</Badge> : null}
        </span>
        <Button variant={ButtonVariant.OUTLINE} disabled={current || Boolean(this.installing)} onClick={onInstall}>
          {this.installing === key ? AdminI18n.t('plugins.versions.installing') : AdminI18n.t('plugins.versions.install')}
        </Button>
      </div>
    );
  }

  private section(title: string, rows: ReactNode[], empty: string): ReactNode {
    return (
      <div className="flex flex-col">
        <span className="fc-size-xs fc-tone-muted uppercase tracking-wide">{title}</span>
        {rows.length ? <div className="fc-version-list">{rows}</div> : <span className="fc-tone-muted fc-size-sm py-2">{empty}</span>}
      </div>
    );
  }

  render(): ReactNode {
    const data = this.data;
    return (
      <Dialog isOpen={Boolean(this.slug)} onClose={this.onClose} busy={Boolean(this.installing)}
        title={AdminI18n.t('plugins.versions.title', { name: this.name })} description={AdminI18n.t('plugins.versions.description')}>
        {!data && !this.error ? <span className="fc-tone-muted fc-size-sm">{AdminI18n.t('plugins.versions.reading')}</span> : null}
        {data ? (
          <div className="flex flex-col gap-4">
            {this.section(AdminI18n.t('plugins.versions.marketplace'),
              data.marketplace.map((version) => this.row(`m:${version}`, version, '', () => this.installFromMarketplace(version))),
              data.marketplaceError ? AdminI18n.t('plugins.versions.marketplaceUnavailable', { reason: data.marketplaceError }) : AdminI18n.t('plugins.versions.marketplaceNone'))}
            {this.section(AdminI18n.t('plugins.versions.kept'),
              data.kept.map((entry) => this.row(`k:${entry.version}`, entry.version,
                AdminI18n.t('plugins.versions.savedAt', { date: new Date(entry.savedAt).toLocaleString(AdminI18n.locale) }), () => this.installKept(entry.version))),
              AdminI18n.t('plugins.versions.keptNone'))}
          </div>
        ) : null}
        {this.error ? <p className="fc-tone-danger fc-size-sm mt-3">{this.error}</p> : null}
      </Dialog>
    );
  }
}
