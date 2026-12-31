import { TenantOption } from '@/lib/tenants/tenant-option';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** One way into a site: the tenant, and for a workspace which of its two consoles. */
export class SiteSwitcherRow {
  constructor(
    readonly site: TenantOption,
    readonly label: string,
    /** What this way in shows, for a workspace. */
    readonly hint: string,
    readonly mode: string,
    readonly selected: boolean,
  ) {}

  get key(): string {
    return `${this.site.id}:${this.mode}`;
  }

  /** What the row says when pointed at: what it opens, and that it is reached through the platform role only. */
  get title(): string {
    return [this.hint, this.site.platformAccess ? AdminI18n.t('shell.site.viaRole') : ''].filter(Boolean).join(' · ');
  }
}
