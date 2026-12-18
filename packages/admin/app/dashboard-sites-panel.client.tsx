import { ReactNode } from 'react';
import { state } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminClass } from '@/lib/admin-class';
import { DashboardSectionHeading } from '@/app/dashboard-section-heading';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { Badge } from '@/components/ui/view/badge.client';
import { BadgeVariant } from '@/components/ui/enums/badge-variant.enum';

/**
 * One row per site: host, the theme actually serving it, and whether anything broke there today.
 *
 * Hidden on a single-site installation, where a list of one is furniture. Traffic, orders and
 * revenue are deliberately absent: those belong to the plugins that own them, and a site without
 * commerce must show nothing rather than a zero claiming it sold none.
 */
export class DashboardSitesPanel extends AdminComponent {
  private mounted = false;

  @state private sites: Array<Record<string, any>> = [];

  async componentDidMount(): Promise<void> {
    this.mounted = true;
    try {
      const data = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.STATS.SITES);
      if (this.mounted) this.sites = Array.isArray(data?.sites) ? data.sites : [];
    } catch {
      // Not fatal: the panel stays hidden and the rest of the dashboard renders.
    }
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private stateDot(site: Record<string, any>): string {
    if (Number(site.errors24h || 0) > 0) return 'fc-tone-danger-solid';
    // Not published outranks "no theme": a site nobody can reach is the more surprising fact, and it
    // is the one an operator forgets. Amber, not red — it is a state somebody chose, not a fault.
    if (site.visibility && site.visibility !== 'public') return 'fc-tone-warning-solid';
    if (!site.themeSlug) return 'fc-tone-warning-solid';
    return 'fc-tone-success-solid';
  }

  /** What is WRONG, in the fewest words — or what is serving, when nothing is. */
  private statusText(site: Record<string, any>): string {
    const errors = Number(site.errors24h || 0);
    // A workspace with no address of its own has no visitors and no holding page: it is opened in its seller's console.
    if (site.kind === 'workspace' && !site.host) return AdminI18n.t('dashboard.sites.noOwnHost');
    if (site.visibility === 'private') return AdminI18n.t('dashboard.sites.private');
    if (site.visibility === 'unlisted') return AdminI18n.t('dashboard.sites.unlisted');
    if (errors > 0) return `${errors} ${errors === 1 ? 'error' : 'errors'} today`;
    if (!site.themeSlug) return AdminI18n.t('dashboard.sites.noTheme');
    return site.themeSlug;
  }

  render(): ReactNode {
    if (this.sites.length < 2) return null;

    return (
      <div className="space-y-2">
        <DashboardSectionHeading label={AdminI18n.t('shell.account.sites')} count={this.sites.length} />
        <div className={`${AdminClass.SURFACE} divide-y fc-tone-divide`}>
          {this.sites.map((site) => (
            <div key={String(site.id)} className="flex items-center gap-2.5 px-3 py-2">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${this.stateDot(site)}`} />
              <span className="min-w-0 flex-1 truncate fc-size-xs fc-tone-text">
                {String(site.host || site.slug)}
              </span>
              <span className="shrink-0 fc-size-xs fc-tone-muted">{this.statusText(site)}</span>
              {site.state && site.state !== 'active' ? (
                <Badge variant={BadgeVariant.WARNING} className="shrink-0">
                  {AdminI18n.optional(`sites.stateValue.${site.state}`) || String(site.state)}
                </Badge>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    );
  }
}
