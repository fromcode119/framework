import { AdminI18n } from '@/lib/i18n/admin-i18n';
/**
 * One entry in the tenant switcher.
 *
 * A data class rather than a shape, so the display label lives with the data instead of being
 * rebuilt at each call site.
 */
export class TenantOption {
  readonly id: string;
  readonly slug: string;
  /** Where it is shown under a path of another site, else its own host. */
  readonly address: string;

  /**
   * True when the account reaches this tenant only through the platform-admin role, not through a
   * membership — i.e. it is about to work inside a customer it does not belong to. The switcher
   * says so on screen; the audit log alone is too late.
   */
  readonly platformAccess: boolean;
  /** `site` or `workspace` (T6): a workspace is opened as its appearance or configured in the default console. */
  readonly kind: string;
  /** Workspace only: the appearance its own admins see; `''` = default console. */
  readonly appearance: string;

  /** The id of the main site this one is listed in; '' for a main one. */
  readonly under: string;

  private constructor(id: string, slug: string, address: string, platformAccess: boolean, kind: string, appearance: string, under: string) {
    this.under = under;
    this.kind = kind;
    this.appearance = appearance;
    this.id = id;
    this.slug = slug;
    this.address = address;
    this.platformAccess = platformAccess;
  }

  /** What the operator reads. Falls back to the host, then the id — never an empty control. */
  get isWorkspace(): boolean {
    return this.kind === 'workspace';
  }

  /** What "open as its appearance" means for this workspace, in words. */
  get appearanceLabel(): string {
    return this.appearance || AdminI18n.t('lib.defaultConsole');
  }

  get label(): string {
    return this.slug || this.address || this.id;
  }

  /** What it is called where sites are listed by address; a workspace without one goes by its name. */
  get place(): string {
    return this.isWorkspace ? this.label : this.address || this.label;
  }

  static fromList(rows: unknown): TenantOption[] {
    if (!Array.isArray(rows)) return [];
    return rows
      .map((row: any) => new TenantOption(
        String(row?.id ?? '').trim(),
        String(row?.slug ?? '').trim(),
        String(row?.address || row?.primaryHost || '').trim(),
        row?.platformAccess === true,
        String(row?.kind ?? 'site').trim() || 'site',
        String(row?.appearance ?? '').trim(),
        String(row?.under ?? '').trim(),
      ))
      .filter((option) => option.id.length > 0);
  }
}
