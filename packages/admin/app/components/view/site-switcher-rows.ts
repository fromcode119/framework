import { TenantOption } from '@/lib/tenants/tenant-option';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** One way into a site: the tenant, and for a workspace which of its two consoles. */
export class SiteSwitcherRow {
  constructor(
    readonly site: TenantOption,
    readonly label: string,
    readonly detail: string,
    readonly mode: string,
    readonly selected: boolean,
  ) {}
}

/**
 * The rows of the site switcher. A site is one row; a workspace is two, because whoever runs the platform
 * opens it either as its own console or in this one to configure it.
 */
export class SiteSwitcherRows {
  private static readonly APPEARANCE = 'appearance';
  private static readonly CONFIGURE = 'configure';

  /** Past this many sites the list is searched rather than read, and opens with the ones used last. */
  static readonly READABLE = 7;

  static of(site: TenantOption, current: TenantOption | null, mode: string): SiteSwitcherRow[] {
    const here = site.id === current?.id;
    if (!site.isWorkspace) return [new SiteSwitcherRow(site, site.label, site.primaryHost, '', here)];
    return [
      new SiteSwitcherRow(site, `${site.label} · ${site.appearanceLabel}`, AdminI18n.t('shell.site.appearanceHint'), SiteSwitcherRows.APPEARANCE, here && mode !== SiteSwitcherRows.CONFIGURE),
      new SiteSwitcherRow(site, `${site.label} · ${AdminI18n.t('shell.site.configure')}`, AdminI18n.t('shell.site.configureHint'), SiteSwitcherRows.CONFIGURE, here && mode === SiteSwitcherRows.CONFIGURE),
    ];
  }

  /** Sites by name; those whose name or address holds what is typed. */
  static matching(sites: TenantOption[], query: string): TenantOption[] {
    const needle = query.trim().toLocaleLowerCase();
    return sites
      .filter((site) => !needle || site.label.toLocaleLowerCase().includes(needle) || site.primaryHost.toLocaleLowerCase().includes(needle))
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  /**
   * The server's refusal of a switch, in words an operator can act on. Each reason is a different
   * next step — ask for access, use the shared console, read the log — so they are never collapsed
   * into "could not switch", and an unrecognised code is shown rather than hidden.
   */
  static reasonFor(error: unknown): string {
    const code = String((error as { code?: unknown; error?: unknown } | null)?.code
      ?? (error as { error?: unknown } | null)?.error ?? '').trim();
    if (code === 'tenant_access_denied') return AdminI18n.t('shell.site.notAdmin');
    if (code === 'workspace_host_locks_tenant') return AdminI18n.t('shell.site.locked');
    if (code === 'not_multi_tenant') return AdminI18n.t('shell.site.single');
    if (code === 'tenantId_required') return AdminI18n.t('shell.site.noneNamed');
    const message = String((error as { message?: unknown } | null)?.message ?? '').trim();
    if (code) return AdminI18n.t('shell.site.switchFailed', { reason: code });
    return message ? AdminI18n.t('shell.site.switchFailed', { reason: message }) : AdminI18n.t('shell.site.switchFailedNoReason');
  }
}
