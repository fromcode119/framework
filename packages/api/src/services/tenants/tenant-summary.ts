import { ISiteOpening, SiteOpening, CoercionUtils, TenantRecord, TenantRegistryService, WorkspaceSale, CustomerConsole } from '@fromcode119/core';
import { TenantSignupWorkspace } from '@api/services/tenants/tenant-signup-workspace';

/** One tenant as the Sites admin sees it: the registry row plus what is attached to it. */
export class TenantSummary {
  constructor(
    readonly tenant: TenantRecord,
    readonly memberCount: number,
    readonly plugins: string[],
    readonly theme: string | null,
    readonly lastExport: string | null,
    /**
     * How many storefront pages the site actually has.
     *
     * A real, derived number rather than a "last seeded" timestamp: nothing records when a seed ran, and
     * inventing a date the operator never set would be exactly the kind of value that cannot be traced
     * to a control. Zero pages on a storefront site is the visible symptom of a seed that never ran.
     */
    readonly pageCount: number,
    /** Every export archive this site has, with the id the download route takes. */
    readonly exports: Array<{ id: string; filename: string; sizeBytes: number; modifiedAt: string }> = [],
    /**
     * The appearance this tenant actually wears. A workspace's is `tenant.appearance` (the kind
     * lock), already correct from `tenantJson` below — but a SITE's is its own `admin_appearance`
     * SETTING, not the tenant row (which is always `''` there), so the caller reads it separately
     * and passes it here. Without this override the Sites page always showed "Default console" for
     * a site no matter what an operator had assigned it.
     */
    readonly appearance: string = tenant.appearance,
    /** Whether sign-up on this site also creates workspaces, and how (sites only). */
    readonly signupWorkspace: TenantSignupWorkspace = TenantSignupWorkspace.none(),
    /** Where a workspace with no address of its own is opened: its seller's console for customers; '' otherwise. */
    readonly opensAt: string = '',
    /** What a site that is not open yet shows its visitors: the line, the step it is at and the steps to pick from. */
    readonly holding: ISiteOpening = SiteOpening.OPEN,
  ) {}

  /** The host a workspace with no address of its own is opened at, read from the site that sold it. */
  static async opensAtFor(db: any, registry: TenantRegistryService, tenant: TenantRecord): Promise<string> {
    return tenant.isWorkspace && !tenant.primaryHost ? TenantSummary.sellerConsoleOf(db, registry, tenant.id) : '';
  }

  /** The console for customers of the site that sold this workspace; '' when it was not sold or that site has none. */
  static async sellerConsoleOf(db: any, registry: TenantRegistryService, workspaceId: string): Promise<string> {
    const sale = await WorkspaceSale.read(db, workspaceId);
    const seller = sale ? await registry.get(sale.sellerSiteId) : null;
    return CustomerConsole.hostOf(registry, seller);
  }

  /**
   * What creating the site did with its theme's initial content. Only a create answer carries it: it
   * is an outcome of that one request, not a property the site keeps — a later read has nothing to say.
   */
  private creation: { themeSeeded: boolean; themeSeedReason: string | null; warnings: string[] } | null = null;
  private adopted: { slug: string; primaryHost: string } | null = null;

  /** `adopted`: the site this deployment itself became in the same request, when it was a single site. */
  withCreation(outcome: { themeSeeded: boolean; themeSeedReason: string | null; warnings: string[] }, adopted: { slug: string; primaryHost: string } | null = null): this {
    this.creation = outcome;
    this.adopted = adopted;
    return this;
  }

  toJSON(): Record<string, unknown> {
    return {
      ...(this.creation ? { themeSeeded: this.creation.themeSeeded, themeSeedReason: this.creation.themeSeedReason, warnings: this.creation.warnings } : {}),
      ...(this.adopted ? { adopted: { ...this.adopted } } : {}),
      ...TenantSummary.tenantJson(this.tenant),
      memberCount: this.memberCount,
      pageCount: this.pageCount,
      exports: this.exports,
      plugins: this.plugins,
      theme: this.theme,
      lastExport: this.lastExport,
      appearance: this.appearance,
      signupWorkspace: this.signupWorkspace.toJSON(),
      opensAt: this.opensAt,
      closedByPlan: this.holding.closed,
      closedAt: this.holding.closedAt,
      archivedAt: this.holding.archivedAt,
      holdingMessage: this.holding.message,
      holdingStage: this.holding.stages.find((stage) => stage.current)?.value ?? '',
      holdingStages: this.holding.stages,
      holdingReadyAt: this.holding.readyAt,
    };
  }

  static tenantJson(tenant: TenantRecord): Record<string, unknown> {
    return {
      id: tenant.id, slug: tenant.slug, primaryHost: tenant.primaryHost, hostAliases: tenant.hostAliases,
      // Host -> role, for the hosts where the operator chose one. Absent means the tenant default.
      hostRoles: tenant.hostRoles,
      // Host -> the extension that api host answers at its root. Absent means the api itself.
      hostPlugins: tenant.hostPlugins,
      // Where the site's storefront hosts also serve its console (`/admin`); '' for nowhere.
      consolePath: tenant.consolePath,
      // Where the site is shown under a path of another site (`example.com/de`); '' for its own hosts.
      publicAddress: String(tenant.publicAddress ?? ''),
      state: tenant.state, isActive: tenant.isActive, kind: tenant.kind.value,
      // Both the stored value and what it MEANS. The admin shows a badge and a banner from these, and
      // deriving "is this site hidden" from the string at three call sites is how they drift apart.
      visibility: String(tenant.visibility.value),
      environment: String(tenant.environment.value),
      isIndexable: tenant.isIndexable,
      appearance: tenant.appearance,
    };
  }

  /** `roles` is JSON in Postgres; a raw-manager read may hand it back as text. */
  static roles(value: unknown): string[] {
    let parsed: unknown = value;
    if (typeof value === 'string') {
      try { parsed = JSON.parse(value); } catch { parsed = []; }
    }
    return Array.isArray(parsed) ? parsed.map((role) => CoercionUtils.toString(role)).filter(Boolean) : [];
  }
}
