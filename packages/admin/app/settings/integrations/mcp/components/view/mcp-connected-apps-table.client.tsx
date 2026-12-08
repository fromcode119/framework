import { ReactNode } from 'react';
import { prop } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Badge } from '@/components/ui/view/badge.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { BadgeVariant } from '@/components/ui/enums/badge-variant.enum';
import { DataTable } from '@/components/ui/view/data-table.client';
import { EmptyState } from '@/components/ui/view/empty-state.client';
import { IMcpToken } from '@/app/settings/integrations/mcp/interfaces/mcp-token.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminServices } from '@/lib/admin-services';
import { DateService } from '@/lib/services/date-service';

/**
 * Apps a person let in through the consent page, one row per app per person per site: the name the
 * app gave (unverified — nobody vouched for it), the site, what it may reach, when it was approved and
 * last used. Disconnecting revokes its key at once; the app must ask again to get back in.
 */
export class McpConnectedAppsTable extends AdminComponent {
  declare props: Pick<McpConnectedAppsTable, 'apps' | 'multiTenant' | 'onDisconnect'>;

  @prop declare apps: IMcpToken[];
  @prop declare multiTenant: boolean;
  @prop declare onDisconnect: (app: IMcpToken) => void;

  private appCell(app: IMcpToken): ReactNode {
    return (
      <span className="fc-dt-lines">
        <span className="fc-dt-inline">
          <span className="fc-dt-strong">{app.client?.name || app.label}</span>
          <span className="fc-dt-quiet">{AdminI18n.t('settings.integrations.connectedAppUnverified')}</span>
        </span>
        {app.account ? <span className="fc-dt-quiet">{app.account}</span> : null}
      </span>
    );
  }

  private get dates(): DateService {
    return AdminServices.getInstance().date;
  }

  private get columns(): any[] {
    return [
      { header: AdminI18n.t('settings.integrations.connectedApp'), id: 'app', accessor: (app: IMcpToken) => this.appCell(app) },
      ...(this.multiTenant ? [{ header: AdminI18n.t('settings.integrations.site'), id: 'site', accessor: (app: IMcpToken) => <Badge variant={BadgeVariant.GRAY}>{app.site || '—'}</Badge> }] : []),
      {
        header: AdminI18n.t('settings.integrations.connectedAppAccess'), id: 'scopes', className: 'fc-dt-fill fc-dt-wrap',
        accessor: (app: IMcpToken) => <span className="fc-chip-row fc-chip-row--cell">{app.scopes.map((scope) => <Badge key={scope} variant={BadgeVariant.GRAY}>{scope}</Badge>)}</span>,
      },
      { header: AdminI18n.t('settings.integrations.connectedAppApproved'), id: 'created', accessor: (app: IMcpToken) => this.dates.formatDateTime(app.createdAt) || '—' },
      { header: AdminI18n.t('settings.integrations.lastUsed'), id: 'lastUsed', accessor: (app: IMcpToken) => this.dates.formatDateTime(app.lastUsedAt) || AdminI18n.t('settings.integrations.never') },
    ];
  }

  render(): ReactNode {
    if (!this.apps.length) return <EmptyState inline title={AdminI18n.t('settings.integrations.noConnectedApps')} />;
    return (
      <DataTable
        columns={this.columns}
        data={this.apps.map((app) => ({ ...app, id: app.tokenId }))}
        actions={(app: IMcpToken) => (
          <Button variant={ButtonVariant.GHOST} onClick={() => this.onDisconnect(app)}>{AdminI18n.t('settings.integrations.disconnect')}</Button>
        )}
      />
    );
  }
}
