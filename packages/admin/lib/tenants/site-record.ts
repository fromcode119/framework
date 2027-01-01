import { CoercionUtils } from '@fromcode119/core/client';
import { SiteMember } from '@/lib/tenants/site-member';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** One site (tenant) as `/system/admin/tenants` describes it. */
export class SiteRecord {
  private constructor(
    readonly id: string,
    readonly slug: string,
    readonly primaryHost: string,
    readonly hostAliases: string[],
    /** Host -> role, where the operator chose one. Absent means this site's default. */
    readonly hostRoles: Record<string, string>,
    readonly state: string,
    readonly memberCount: number,
    readonly plugins: string[],
    readonly theme: string | null,
    readonly lastExport: string | null,
    /** `site` (storefront) or `workspace` (its domain serves the console). */
    readonly kind: string,
    /** `private` | `unlisted` | `public` — whether the site is open to visitors and to crawlers. */
    readonly visibility: string,
    /** `production` | `non-production` — whether this site may email, take payment, ship or run jobs. */
    readonly environment: string,
    /**
     * The appearance this tenant's console wears. For a workspace, the kind lock on the tenant row;
     * for a site, its own `admin_appearance` setting — a site chooses one, a workspace is fixed to
     * one. `''` = default console either way.
     */
    readonly appearance: string,
    /** Storefront pages this site actually has. Zero on a storefront site means its seed never ran. */
    readonly pageCount: number,
    /** Export archives for this site, newest first, each with the id the download route takes. */
    readonly exports: Array<{ id: string; filename: string; sizeBytes: number; modifiedAt: string }>,
    /** Where the site's console also answers on its own storefront hosts (`/admin`); `''` for nowhere. */
    readonly consolePath: string,
    /** Sign-up on this site also creates the person a workspace from `preset`, at `<name>.<domain>` or, with no domain, with no address of its own. No preset: off. */
    readonly signupWorkspace: { preset: string; domain: string; held: boolean; readyHours: number; closes: boolean; daysOff: string[]; archiveDays: number } = { preset: '', domain: '', held: false, readyHours: 0, closes: false, daysOff: [], archiveDays: 0 },
    /** Host -> the extension that api host answers at its root, where the operator bound one. */
    readonly hostPlugins: Record<string, string> = {},
    /** Where a workspace with no address of its own is opened: the console of the site that sold it. */
    readonly opensAt: string = '',
    /** What the site tells its visitors while it is not open. */
    readonly holdingMessage: string = '',
    /** The step of the work shown while the site is not open, and the steps its theme offers. */
    readonly holdingStage: string = '',
    readonly holdingStages: Array<{ value: string; label: string }> = [],
    /** When it is promised to be ready while it is not open; '' for no promise. */
    readonly holdingReadyAt: string = '',
    /** Closed because its buyer's plan ended. */
    readonly closedByPlan: boolean = false,
    /** Where the site is shown under a path of another site (`example.com/de`); `''` for its own hosts. */
    readonly publicAddress: string = '',
    /** When its buyer's plan ended and it closed, and when it was archived after that; '' for neither. */
    readonly closedAt: string = '',
    readonly archivedAt: string = '',
  ) {}

  /** False for a workspace opened only in its seller's console, and a site shown only under another's domain. */
  get hasOwnHost(): boolean {
    return Boolean(this.primaryHost);
  }

  /** The address people know it by: where it is shown, else its own host; `''` for neither. */
  get address(): string {
    return this.publicAddress || this.primaryHost;
  }

  /** The address to show, or where a workspace without one is opened. */
  get addressLabel(): string {
    if (this.address) return this.address;
    return this.opensAt ? AdminI18n.t('sites.opensAt', { host: this.opensAt }) : AdminI18n.t('sites.noOwnHost');
  }

  get isWorkspace(): boolean {
    return this.kind === 'workspace';
  }

  get isActive(): boolean {
    return this.state === 'active';
  }

  /** Open to everyone and indexable. Anything else is shown as a warning in the admin. */
  get isPublic(): boolean {
    return this.visibility === 'public';
  }

  /** Closed to visitors entirely — only this site's own admins see it. */
  get isPrivate(): boolean {
    return this.visibility === 'private';
  }

  get hosts(): string[] {
    return [this.primaryHost, ...this.hostAliases].filter(Boolean);
  }

  /** The site's storefront, for an "open" link. `http` in local development is the operator's business elsewhere — this only names the host. */
  get storefrontUrl(): string {
    return `//${this.address}`;
  }

  static from(raw: unknown): SiteRecord {
    const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
    return new SiteRecord(
      CoercionUtils.toString(input.id),
      CoercionUtils.toString(input.slug),
      CoercionUtils.toString(input.primaryHost),
      Array.isArray(input.hostAliases) ? input.hostAliases.map((h: unknown) => CoercionUtils.toString(h)) : [],
      SiteRecord.roles(input.hostRoles),
      CoercionUtils.toString(input.state) || 'active',
      CoercionUtils.toNumber(input.memberCount),
      Array.isArray(input.plugins) ? input.plugins.map((p: unknown) => CoercionUtils.toString(p)) : [],
      input.theme ? CoercionUtils.toString(input.theme) : null,
      input.lastExport ? CoercionUtils.toString(input.lastExport) : null,
      CoercionUtils.toString(input.kind) || 'site',
      // `private` when the server said nothing: the closed answer, matching the column's default.
      // Reading an unknown site as public would show "open" for a site nobody has published.
      CoercionUtils.toString(input.visibility) || 'private',
      // `production` when the server said nothing — the column's default, and the permissive answer
      // on purpose: reading a live site as muted would show a brake nobody applied.
      CoercionUtils.toString(input.environment) || 'production',
      CoercionUtils.toString(input.appearance),
      CoercionUtils.toNumber(input.pageCount),
      Array.isArray(input.exports) ? input.exports.map((e: any) => ({
        id: CoercionUtils.toString(e?.id),
        filename: CoercionUtils.toString(e?.filename),
        sizeBytes: CoercionUtils.toNumber(e?.sizeBytes),
        modifiedAt: CoercionUtils.toString(e?.modifiedAt),
      })) : [],
      CoercionUtils.toString(input.consolePath),
      {
        preset: CoercionUtils.toString(input.signupWorkspace?.preset),
        domain: CoercionUtils.toString(input.signupWorkspace?.domain),
        held: input.signupWorkspace?.held === true,
        readyHours: CoercionUtils.toNumber(input.signupWorkspace?.readyHours),
        closes: input.signupWorkspace?.closes === true,
        daysOff: Array.isArray(input.signupWorkspace?.daysOff) ? input.signupWorkspace.daysOff.map(String) : [],
        archiveDays: CoercionUtils.toNumber(input.signupWorkspace?.archiveDays),
      },
      SiteRecord.roles(input.hostPlugins),
      CoercionUtils.toString(input.opensAt),
      CoercionUtils.toString(input.holdingMessage),
      CoercionUtils.toString(input.holdingStage),
      Array.isArray(input.holdingStages) ? input.holdingStages.map((entry: any) => ({ value: CoercionUtils.toString(entry?.value), label: CoercionUtils.toString(entry?.label) })) : [],
      CoercionUtils.toString(input.holdingReadyAt),
      input.closedByPlan === true,
      CoercionUtils.toString(input.publicAddress),
      CoercionUtils.toString(input.closedAt),
      CoercionUtils.toString(input.archivedAt),
    );
  }

  /** Host -> role (or -> extension slug), as the api sends it. Anything that is not a plain object reads as "none declared". */
  private static roles(value: unknown): Record<string, string> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .map(([host, role]) => [CoercionUtils.toString(host).toLowerCase(), CoercionUtils.toString(role)])
        .filter(([host, role]) => host.length > 0 && role.length > 0),
    );
  }

  static fromList(raw: unknown): SiteRecord[] {
    return Array.isArray(raw) ? raw.map((entry) => SiteRecord.from(entry)) : [];
  }
}
