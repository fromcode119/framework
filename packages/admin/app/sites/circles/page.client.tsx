import type { ReactNode } from 'react';
import { bound, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { Button } from '@/components/ui/view/button.client';
import { CompactPageHeader } from '@/components/ui/view/compact-page-header.client';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { ListShell } from '@/components/ui/view/list-shell.client';
import { Loader } from '@/components/ui/view/loader.client';
import { LoadErrorPanel } from '@/components/ui/view/load-error-panel.client';
import { PlatformScopeGate } from '@/components/view/platform-scope-gate.client';
import { PlatformOnlyPanel } from '@/components/view/platform-only-panel.client';
import { PlatformAccess } from '@/lib/tenants/platform-access';
import { CircleRecord } from '@/lib/tenants/circle-record';
import { CirclesClient } from '@/lib/tenants/circles-client';
import type { CircleDraft } from '@/lib/tenants/circle-draft';
import { SiteRecord } from '@/lib/tenants/site-record';
import { SitesClient } from '@/lib/tenants/sites-client';
import { CircleSheet } from '@/app/sites/circles/circle-sheet.client';
import { CirclesTable } from '@/app/sites/circles/circles-table.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** Which sites share one account and one sign-in. A site in no circle is on its own. */
export class CirclesPageClient extends AdminComponent {
  @state private circles: CircleRecord[] = [];
  @state private sites: SiteRecord[] = [];
  @state private loading = true;
  @state private loadError = '';
  @state private sheetOpen = false;
  /** Counts openings, so each one mounts a sheet of its own. */
  @state private sheetKey = 0;
  @state private editing: CircleRecord | null = null;
  @state private deleting: CircleRecord | null = null;
  @state private saving = false;
  @state private saveError = '';

  private get canManagePlatform(): boolean {
    return PlatformAccess.canManagePlatform(this.auth.user);
  }

  componentDidMount(): void {
    if (!this.canManagePlatform) {
      this.loading = false;
      return;
    }
    void this.load();
  }

  @bound private async load(): Promise<void> {
    this.loadError = '';
    try {
      const [circles, sites] = await Promise.all([CirclesClient.list(), SitesClient.list()]);
      this.circles = circles;
      this.sites = sites.sites;
    } catch (error: any) {
      this.loadError = String(error?.message || AdminI18n.t('circles.couldNotLoad'));
    } finally {
      this.loading = false;
    }
  }

  private open(circle: CircleRecord | null): void {
    this.editing = circle;
    this.saveError = '';
    this.sheetKey += 1;
    this.sheetOpen = true;
  }

  @bound private openNew(): void {
    this.open(null);
  }

  @bound private openExisting(circle: CircleRecord): void {
    this.open(circle);
  }

  @bound private closeSheet(): void {
    this.sheetOpen = false;
  }

  @bound private async save(draft: CircleDraft): Promise<void> {
    this.saving = true;
    this.saveError = '';
    try {
      await CirclesClient.save(this.editing?.id ?? '', draft);
      this.sheetOpen = false;
      await this.load();
    } catch (error: any) {
      this.saveError = String(error?.message || AdminI18n.t('circles.notSaved'));
    } finally {
      this.saving = false;
    }
  }

  @bound private askDelete(circle: CircleRecord): void {
    this.deleting = circle;
  }

  @bound private closeDelete(): void {
    this.deleting = null;
  }

  @bound private async confirmDelete(): Promise<void> {
    if (!this.deleting) return;
    this.saving = true;
    try {
      await CirclesClient.remove(this.deleting.id);
      this.deleting = null;
      await this.load();
    } catch (error: any) {
      this.deleting = null;
      this.loadError = String(error?.message || AdminI18n.t('circles.notDeleted'));
    } finally {
      this.saving = false;
    }
  }

  private renderBody(): ReactNode {
    if (!this.canManagePlatform) return <PlatformOnlyPanel detail={AdminI18n.t('circles.platformOnly')} />;
    if (this.loading) return <Loader label={AdminI18n.t('circles.loading')} />;
    if (this.loadError) return <LoadErrorPanel title={AdminI18n.t('circles.unavailable')} message={this.loadError} onRetry={this.load} />;
    return (
      <ListShell>
        <CirclesTable circles={this.circles} sites={this.sites} onEdit={this.openExisting} onDelete={this.askDelete} />
      </ListShell>
    );
  }

  render(): ReactNode {
    return (
      <PlatformScopeGate page what={AdminI18n.t('circles.circles')}>
        <div className="fc-sites">
          <CompactPageHeader
            theme={this.theme}
            icon={<FrameworkIcons.Link size={18} strokeWidth={2} />}
            title={AdminI18n.t('circles.circles')}
            subtitle={AdminI18n.t('circles.subtitle')}
            backHref={AdminConstants.ROUTES.SITES.ROOT}
            actions={this.canManagePlatform && this.sites.length ? (
              <Button onClick={this.openNew} icon={<FrameworkIcons.Plus size={14} />}>{AdminI18n.t('circles.newCircle')}</Button>
            ) : null}
          />
          <div className="fc-sites__body">{this.renderBody()}</div>
          <CircleSheet
            key={this.sheetKey}
            isOpen={this.sheetOpen}
            circle={this.editing}
            circles={this.circles}
            sites={this.sites}
            saving={this.saving}
            error={this.saveError}
            onClose={this.closeSheet}
            onSave={this.save}
          />
          <ConfirmDialog
            isOpen={this.deleting !== null}
            onClose={this.closeDelete}
            onConfirm={this.confirmDelete}
            isLoading={this.saving}
            title={this.deleting ? AdminI18n.t('circles.deleteTitle', { name: this.deleting.name }) : ''}
            description={AdminI18n.t('circles.deleteExplained')}
            confirmLabel={AdminI18n.t('circles.delete')}
          />
        </div>
      </PlatformScopeGate>
    );
  }
}
