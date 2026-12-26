import { SystemConstants } from '@core/constants/system.constants';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { TenantVisibility } from '@core/enums/tenant-visibility.enum';
import { TenantMembership } from '@core/tenant/tenant-membership';
import { WorkspaceSale } from '@core/tenant/workspace-sale';
import { IWorkspacePlanGrant } from '@core/tenant/interfaces/workspace-plan-grant.interface';

/**
 * A selling site setting the plan on the workspaces it sold.
 *
 * Reaches only workspaces whose recorded seller IS the calling site and whose recorded owner is the
 * account named: a site can change what it sold, never another site's workspace, never one made by hand.
 */
export class WorkspacePlanGrants {
  /** The longest credit line a selling site may hand a workspace. */
  static readonly ATTRIBUTION_MAX = 200;

  constructor(private readonly db: any) {}

  /**
   * Sets (or, with null, takes back) the plan on every workspace this site sold this account — the site's own
   * account that bought it — while its owner still holds it. Returns how many.
   */
  async grant(sellerSiteId: string, userId: string, grant: IWorkspacePlanGrant | null): Promise<number> {
    const seller = CoercionUtils.toString(sellerSiteId).trim();
    const buyer = CoercionUtils.toString(userId).trim();
    if (!seller || !buyer) return 0;
    const workspaces: string[] = [];
    for (const [workspaceId, sale] of await this.salesBy(seller)) {
      if (sale.buyerUserId === buyer && (await this.soldTo(seller, sale.ownerUserId)).includes(workspaceId)) workspaces.push(workspaceId);
    }
    for (const workspaceId of workspaces) await WorkspaceSale.writePlan(this.db, workspaceId, WorkspacePlanGrants.clean(grant));
    if (workspaces.length && await this.closes(seller)) for (const workspaceId of workspaces) await this.follow(workspaceId, Boolean(WorkspacePlanGrants.clean(grant)));
    return workspaces.length;
  }

  /** Whether the selling site closes what it sold when the plan ends (its record, "Close the site when its plan ends"). */
  private async closes(seller: string): Promise<boolean> {
    const row = await this.db.withTenant(seller, () => this.db.findOne(SystemConstants.TABLE.META, { key: SystemConstants.META_KEY.SIGNUP_WORKSPACE_CLOSES }));
    return CoercionUtils.toBoolean(row?.value, false);
  }

  /** With no plan the site is closed to visitors, and what it was is remembered; with one it is that again. */
  private async follow(workspaceId: string, paid: boolean): Promise<void> {
    const [sale, site] = [await WorkspaceSale.read(this.db, workspaceId), await TenantResolverService.shared(this.db).resolveById(workspaceId)];
    if (!sale || !site || paid !== Boolean(sale.closedFrom)) return;
    const visibility = paid ? sale.closedFrom : TenantVisibility.PRIVATE.value;
    await sale.with({ closedFrom: paid ? '' : String(site.visibility.value) }).write(this.db, workspaceId);
    await this.db.withPlatformAdmin(() => this.db.update(SystemConstants.TABLE.TENANTS, { id: workspaceId }, { visibility, updated_at: new Date() }));
    TenantResolverService.shared(this.db).invalidate();
  }

  /** The workspaces this site sold this account that the account is still an active member of. */
  async soldTo(sellerSiteId: string | readonly string[], userId: string): Promise<string[]> {
    return this.soldWorkspacesOf(sellerSiteId, userId, true);
  }

  /**
   * Every workspace this site sold that the account is an active member of — the buyer's own and the
   * ones its buyer invited the account into. What the site's customer console may open for this person:
   * nothing a site sold that has shut the person out, whichever way they sign in.
   */
  async memberOfSoldBy(sellerSiteId: string | readonly string[], userId: string): Promise<string[]> {
    return this.soldWorkspacesOf(sellerSiteId, userId, false);
  }

  /** Whether any of these accounts is an active member anywhere but on this site: without that, nothing sold can be theirs. */
  async worksElsewhere(siteId: string, userIds: string[]): Promise<boolean> {
    const rows = await this.db.withPlatformAdmin(() => this.db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { user_id: { in: userIds } } }));
    return (rows ?? []).map((row: any) => TenantMembership.from(row)).some((membership: TenantMembership) => membership.isActive && membership.tenantId !== siteId);
  }

  private async soldWorkspacesOf(sellerSiteId: string | readonly string[], userId: string, boughtByThem: boolean): Promise<string[]> {
    const asked = [sellerSiteId].flat().map((id) => CoercionUtils.toString(id).trim()).filter(Boolean);
    const member = CoercionUtils.toString(userId).trim();
    if (!asked.length || !member) return [];
    const rows = await this.db.withPlatformAdmin(() => this.db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { user_id: member } }));
    const memberships: TenantMembership[] = (rows ?? []).map((row: any) => TenantMembership.from(row));
    // A plan is set on what was bought whatever the person's standing; opening it asks for that standing.
    const sellers = boughtByThem ? asked : asked.filter((id) => !memberships.some((held) => held.tenantId === id && !held.isActive));
    const sold: string[] = [];
    for (const membership of memberships) {
      if (!membership.isActive || asked.includes(membership.tenantId)) continue;
      const sale = await WorkspaceSale.read(this.db, membership.tenantId);
      if (sale && sellers.includes(sale.sellerSiteId) && (!boughtByThem || sale.ownerUserId === member)) sold.push(membership.tenantId);
    }
    return sold;
  }

  /**
   * The site's own accounts that bought a workspace here, each once — so a site whose plans change can hand
   * every buyer their plan again. Read from the sale rows the platform wrote; nothing another site sold.
   */
  async owners(sellerSiteId: string): Promise<string[]> {
    const seller = CoercionUtils.toString(sellerSiteId).trim();
    if (!seller) return [];
    return [...new Set([...(await this.salesBy(seller)).values()].map((sale) => sale.buyerUserId))];
  }

  /** Whether this account bought from the site, and nothing it bought has been handed over yet. */
  async building(sellerSiteId: string, buyerUserId: string): Promise<boolean> {
    const seller = CoercionUtils.toString(sellerSiteId).trim();
    const buyer = CoercionUtils.toString(buyerUserId).trim();
    if (!seller || !buyer) return false;
    const sales = [...(await this.salesBy(seller)).values()].filter((sale) => sale.buyerUserId === buyer);
    return sales.length > 0 && sales.every((sale) => sale.held);
  }

  /** Every sale this site made, by workspace. Each is read in its workspace's own scope. */
  private async salesBy(seller: string): Promise<Map<string, WorkspaceSale>> {
    const tenants = await this.db.withPlatformAdmin(() => this.db.find(SystemConstants.TABLE.TENANTS, {}));
    const sales = new Map<string, WorkspaceSale>();
    for (const tenant of tenants ?? []) {
      const id = CoercionUtils.toString(tenant?.id).trim();
      if (!id || id === seller) continue;
      const sale = await WorkspaceSale.read(this.db, id);
      if (sale?.sellerSiteId === seller) sales.set(id, sale);
    }
    return sales;
  }

  private static clean(grant: IWorkspacePlanGrant | null): IWorkspacePlanGrant | null {
    if (!grant) return null;
    const slug = CoercionUtils.toString(grant.plan?.slug).trim();
    if (!slug) return null;
    const limits: Record<string, number> = {};
    for (const [key, amount] of Object.entries(CoercionUtils.toObject(grant.limits))) {
      const number = Number(amount);
      if (/^[a-z0-9-]+:[A-Za-z0-9_-]+$/.test(key) && Number.isFinite(number) && number >= 0) limits[key] = Math.floor(number);
    }
    const upgradeUrl = CoercionUtils.toString(grant.upgradeUrl).trim();
    const attribution = CoercionUtils.toString(grant.attribution).trim().slice(0, WorkspacePlanGrants.ATTRIBUTION_MAX);
    return { plan: { slug, name: CoercionUtils.toString(grant.plan?.name).trim() }, limits, upgradeUrl: /^https?:\/\//.test(upgradeUrl) ? upgradeUrl : '', attribution, details: WorkspaceSale.details(grant.details) };
  }
}
