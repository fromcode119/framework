import { SystemConstants } from '@core/constants/system.constants';
import { CoercionUtils } from '@core/utils/coercion-utils';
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

  /** Sets (or, with null, takes back) the plan on every workspace this site sold this account. Returns how many. */
  async grant(sellerSiteId: string, userId: string, grant: IWorkspacePlanGrant | null): Promise<number> {
    const seller = CoercionUtils.toString(sellerSiteId).trim();
    const owner = CoercionUtils.toString(userId).trim();
    if (!seller || !owner) return 0;
    const workspaces = await this.soldTo(seller, owner);
    for (const workspaceId of workspaces) await WorkspaceSale.writePlan(this.db, workspaceId, WorkspacePlanGrants.clean(grant));
    return workspaces.length;
  }

  /** The workspaces this site sold this account that the account is still an active member of. */
  async soldTo(sellerSiteId: string, userId: string): Promise<string[]> {
    return this.soldWorkspacesOf(sellerSiteId, userId, true);
  }

  /**
   * Every workspace this site sold that the account is an active member of — the buyer's own and the
   * ones its buyer invited the account into. What the site's customer console may open for this person.
   */
  async memberOfSoldBy(sellerSiteId: string, userId: string): Promise<string[]> {
    return this.soldWorkspacesOf(sellerSiteId, userId, false);
  }

  private async soldWorkspacesOf(sellerSiteId: string, userId: string, boughtByThem: boolean): Promise<string[]> {
    const seller = CoercionUtils.toString(sellerSiteId).trim();
    const member = CoercionUtils.toString(userId).trim();
    if (!seller || !member) return [];
    const memberships = await this.db.withPlatformAdmin(() => this.db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { user_id: member } }));
    const sold: string[] = [];
    for (const membership of (memberships ?? []).map((row: any) => TenantMembership.from(row))) {
      if (!membership.isActive || membership.tenantId === seller) continue;
      const sale = await WorkspaceSale.read(this.db, membership.tenantId);
      if (sale && sale.sellerSiteId === seller && (!boughtByThem || sale.ownerUserId === member)) sold.push(membership.tenantId);
    }
    return sold;
  }

  /**
   * The accounts this site sold a workspace to, each once — so a site whose plans change can hand every
   * owner their plan again. Read from the sale rows the platform wrote; nothing another site sold.
   */
  async owners(sellerSiteId: string): Promise<string[]> {
    const seller = CoercionUtils.toString(sellerSiteId).trim();
    if (!seller) return [];
    // Each sale is read in its workspace's own scope, the same way `grant` reads it.
    const tenants = await this.db.withPlatformAdmin(() => this.db.find(SystemConstants.TABLE.TENANTS, {}));
    const owners = new Set<string>();
    for (const tenant of tenants ?? []) {
      const id = CoercionUtils.toString(tenant?.id).trim();
      if (!id || id === seller) continue;
      const sale = await WorkspaceSale.read(this.db, id);
      if (sale?.sellerSiteId === seller) owners.add(sale.ownerUserId);
    }
    return [...owners];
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
