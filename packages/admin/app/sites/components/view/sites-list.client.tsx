import { ReactNode } from 'react';
import { ThemeMode } from '@fromcode119/core/client';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { ListShell } from '@/components/ui/view/list-shell.client';
import { Tabs } from '@/components/ui/view/tabs.client';
import { SitesTable } from '@/app/sites/components/view/sites-table.client';
import { SiteRecord } from '@/lib/tenants/site-record';
import { SiteInventory } from '@/lib/tenants/site-inventory';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The sites list, with the customers' workspaces apart from the sites.
 *
 * A site that sells workspaces makes one for every person who signs up on it, so mixed into one list
 * they bury the few sites an operator actually runs. Both are still tenants and manageable here; the
 * tabs only say which is which, with the count of each.
 */
export class SitesList extends PureReactor {
  private static readonly SITES = 'sites';
  private static readonly WORKSPACES = 'workspaces';

  @prop declare theme: ThemeMode;
  @prop declare sites: SiteRecord[];
  @prop declare inventory: SiteInventory;
  @prop declare busyId: string | null;
  @prop declare onOpen: (site: SiteRecord) => void;
  @prop declare onExport: (site: SiteRecord) => void;
  @prop declare onToggleState: (site: SiteRecord) => void;
  @prop declare onDelete: (site: SiteRecord) => void;

  @state part = SitesList.SITES;

  private get ownSites(): SiteRecord[] {
    return this.sites.filter((site) => !site.isWorkspace);
  }

  private get workspaces(): SiteRecord[] {
    return this.sites.filter((site) => site.isWorkspace);
  }

  private get showingWorkspaces(): boolean {
    return this.part === SitesList.WORKSPACES;
  }

  @bound
  private onPart(id: string): void {
    this.part = id;
  }

  render(): ReactNode {
    return (
      <ListShell lead={(
        <Tabs label={AdminI18n.t('sites.sites')} value={this.part} onChange={this.onPart}
          tabs={[
            { id: SitesList.SITES, label: AdminI18n.t('sites.tabSites'), count: this.ownSites.length },
            { id: SitesList.WORKSPACES, label: AdminI18n.t('sites.tabWorkspaces'), count: this.workspaces.length },
          ]} />
      )}>
        <SitesTable
          theme={this.theme}
          sites={this.showingWorkspaces ? this.workspaces : this.ownSites}
          inventory={this.inventory}
          busyId={this.busyId}
          onOpen={this.onOpen}
          onExport={this.onExport}
          onToggleState={this.onToggleState}
          onDelete={this.onDelete}
          emptyMessage={this.showingWorkspaces ? AdminI18n.t('sites.noWorkspacesYet') : AdminI18n.t('sites.noSitesYetCreateOne')}
        />
      </ListShell>
    );
  }
}
