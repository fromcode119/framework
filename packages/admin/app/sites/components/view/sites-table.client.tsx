import { ReactNode } from 'react';
import { ThemeMode } from '@fromcode119/core/client';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { Badge } from '@/components/ui/view/badge.client';
import { BadgeVariant } from '@/components/ui/enums/badge-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { DataTable } from '@/components/ui/view/data-table.client';
import { Column } from '@/components/ui/column';
import { SiteRecord } from '@/lib/tenants/site-record';
import { SiteInventory } from '@/lib/tenants/site-inventory';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** The sites list. Presentational: every action is a callback into the page. */
export class SitesTable extends PureReactor {
  @prop declare theme: ThemeMode;
  @prop declare sites: SiteRecord[];
  @prop declare inventory: SiteInventory;
  @prop declare busyId: string | null;
  @prop declare onOpen: (site: SiteRecord) => void;
  @prop declare onExport: (site: SiteRecord) => void;
  @prop declare onToggleState: (site: SiteRecord) => void;
  @prop declare onDelete: (site: SiteRecord) => void;
  @prop declare emptyMessage: string;

  private get columns(): Column<SiteRecord>[] {
    return [
      { id: 'site', header: AdminI18n.t('sites.site'), accessor: (site) => (
        <div className="fc-sites__name">
          <span className="fc-sites__slug">{site.slug}</span>
          <span className="fc-sites__id">{AdminI18n.t('sites.idLabel', { id: site.id })}</span>
        </div>
      ) },
      { id: 'hosts', header: AdminI18n.t('sites.hosts'), accessor: (site) => (
        <div className="fc-sites__hosts">
          {site.address
            ? <span className="fc-sites__host fc-sites__host--primary">{site.address}</span>
            : <span className="fc-sites__none">{site.addressLabel}</span>}
          {(site.publicAddress ? site.hosts : site.hostAliases).map((alias) => <span key={alias} className="fc-sites__host">{alias}</span>)}
        </div>
      ) },
      { id: 'kind', header: AdminI18n.t('sites.kind'), accessor: (site) => (
        <div className="fc-sites__name">
          <Badge variant={site.isWorkspace ? BadgeVariant.INFO : BadgeVariant.GRAY}>{site.isWorkspace ? AdminI18n.t('sites.kindWorkspace') : AdminI18n.t('sites.kindSite')}</Badge>
          {site.isWorkspace ? <span className="fc-sites__id">{site.appearance || AdminI18n.t('sites.defaultConsole2')}</span> : null}
        </div>
      ) },
      // Visibility sits beside State because they are the two questions an operator asks about a site
      // and they are NOT the same: a suspended site has no admin, a private one is simply not
      // published yet. Showing only one of them is what made "why can nobody see this?" a guess.
      { id: 'visibility', header: AdminI18n.t('sites.visible'), accessor: (site) => (
        <Badge variant={site.isPublic ? BadgeVariant.SUCCESS : BadgeVariant.WARNING}>{AdminI18n.optional(`sites.visibilityValue.${site.visibility}`) || site.visibility}</Badge>
      ) },
      { id: 'state', header: AdminI18n.t('sites.state'), accessor: (site) => (
        <Badge variant={site.isActive ? BadgeVariant.SUCCESS : BadgeVariant.WARNING}>{AdminI18n.optional(`sites.stateValue.${site.state}`) || site.state}</Badge>
      ) },
      { id: 'members', header: AdminI18n.t('sites.members'), accessor: (site) => String(site.memberCount) },
      { id: 'plugins', header: AdminI18n.t('sites.plugins'), accessor: (site) => (site.plugins.length ? site.plugins.map((slug) => this.pluginName(slug)).join(', ') : <span className="fc-sites__none">{AdminI18n.t('sites.none')}</span>) },
      { id: 'theme', header: AdminI18n.t('sites.theme'), accessor: (site) => (site.theme ? site.theme : <span className="fc-sites__none">{AdminI18n.t('sites.noThemeShort')}</span>) },
      { id: 'export', header: AdminI18n.t('sites.lastExport'), accessor: (site) => (site.lastExport ? <span className="fc-sites__export" title={site.lastExport}>{SitesTable.exportedAt(site.lastExport)}</span> : <span className="fc-sites__none">{AdminI18n.t('sites.never')}</span>) },
    ];
  }

  /** By its name; the code only of one that is no longer installed. */
  private pluginName(slug: string): string {
    return this.inventory.plugins.find((plugin) => plugin.slug === slug)?.name || slug;
  }

  /** `tenant-<slug>-2026-09-05T12-00-00-000Z.tar.gz` → `2026-09-05 12:00`. The full name is in the title. */
  private static exportedAt(filename: string): string {
    const match = filename.match(/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})/);
    return match ? `${match[1]} ${match[2]}:${match[3]}` : filename;
  }

  private static stop(event: { stopPropagation: () => void }): void {
    event.stopPropagation();
  }

  private renderActions(site: SiteRecord): ReactNode {
    const busy = this.busyId === site.id;
    return (
      // The row itself opens the site; a click on one of its buttons must not ALSO do that.
      <div className="fc-sites__row-actions" onClick={SitesTable.stop}>
        <Button size={FieldSize.SM} variant={ButtonVariant.GHOST} onClick={() => this.onOpen(site)} icon={<FrameworkIcons.Settings size={13} />}>{AdminI18n.t('sites.manage')}</Button>
        <Button size={FieldSize.SM} variant={ButtonVariant.GHOST} isLoading={busy} onClick={() => this.onExport(site)} icon={<FrameworkIcons.Download size={13} />}>{AdminI18n.t('sites.export')}</Button>
        <Button size={FieldSize.SM} variant={ButtonVariant.GHOST} isLoading={busy} onClick={() => this.onToggleState(site)} icon={site.isActive ? <FrameworkIcons.Pause size={13} /> : <FrameworkIcons.Play size={13} />}>
          {site.isActive ? AdminI18n.t('sites.suspend') : AdminI18n.t('sites.reactivate')}
        </Button>
        <Button size={FieldSize.SM} variant={ButtonVariant.GHOST} className="fc-sites__delete" isLoading={busy} onClick={() => this.onDelete(site)} icon={<FrameworkIcons.Trash size={13} />}>{AdminI18n.t('sites.deleteShort')}</Button>
      </div>
    );
  }

  render(): ReactNode {
    return (
      <DataTable
        columns={this.columns}
        data={this.sites}
        actions={(site: SiteRecord) => this.renderActions(site)}
        stickyActions={false}
        onRowClick={this.onOpen}
        emptyMessage={this.emptyMessage}
      />
    );
  }
}
