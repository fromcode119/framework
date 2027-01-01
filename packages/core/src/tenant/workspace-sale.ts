import { SystemConstants } from '@core/constants/system.constants';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { IWorkspacePlanGrant } from '@core/tenant/interfaces/workspace-plan-grant.interface';

/**
 * Which site sold a workspace, to whom, and the plan that site grants it.
 *
 * Two rows in the WORKSPACE's own meta scope, written only by the platform: the sale when sign-up on a
 * site creates the workspace, the plan whenever the owner's plan on that site changes. Neither is a
 * setting: the settings API writes only declared keys, and plugins never read system tables — a
 * workspace's plugins learn their plan through `context.tenants.workspacePlan()`, its administrators
 * cannot raise it themselves.
 */
export class WorkspaceSale {
  static readonly SALE_KEY = SystemConstants.META_KEY.WORKSPACE_SALE;
  static readonly PLAN_KEY = 'workspace_plan';
  /** The most the selling site's plan details may take, as JSON. */
  static readonly DETAILS_MAX = 16384;

  /**
   * `ownerUserId` is the account that holds the workspace (its membership); `buyerUserId` is the selling
   * site's own account that bought it, the one that site's plans and payments are kept under. They are one
   * account unless the buyer's address also has a console account, which then holds the workspace.
   * `held` is a sold site its seller is still building: the buyer may not look at it until it is opened.
   * `closedFrom` is set while the site is closed because the buyer's plan ended: who could open it before.
   * `closedAt` is when that happened and `archivedAt` when the site was then archived, as ISO moments; '' for not.
   */
  constructor(readonly sellerSiteId: string, readonly ownerUserId: string, readonly buyerUserId: string = ownerUserId, readonly held: boolean = false, readonly closedFrom: string = '', readonly closedAt: string = '', readonly archivedAt: string = '') {}

  /** The sale recorded for this workspace, or null for one nobody sold (made by hand, or a site). */
  static async read(db: any, workspaceId: string): Promise<WorkspaceSale | null> {
    const value = await WorkspaceSale.readJson(db, workspaceId, WorkspaceSale.SALE_KEY);
    const seller = CoercionUtils.toString(value?.sellerSiteId).trim();
    const owner = CoercionUtils.toString(value?.ownerUserId).trim();
    const buyer = CoercionUtils.toString(value?.buyerUserId).trim();
    return seller && owner ? new WorkspaceSale(seller, owner, buyer || owner, value?.held === true, CoercionUtils.toString(value?.closedFrom), CoercionUtils.toString(value?.closedAt), CoercionUtils.toString(value?.archivedAt)) : null;
  }

  /** Whether `siteId` is the site that sold this workspace. */
  static async soldBy(db: any, workspaceId: string, siteIds: string | readonly string[]): Promise<boolean> {
    const seller = [siteIds].flat().some(Boolean) ? (await WorkspaceSale.read(db, workspaceId))?.sellerSiteId : '';
    return Boolean(seller) && [siteIds].flat().includes(seller!);
  }

  /** Whether this account bought a site that is still being built, and so may not look at it yet. */
  static async hides(db: any, workspaceId: string, userId: string): Promise<boolean> {
    const sale = await WorkspaceSale.read(db, workspaceId);
    return Boolean(sale?.held) && [sale!.ownerUserId, sale!.buyerUserId].includes(CoercionUtils.toString(userId));
  }

  /** The same sale with some of it changed. */
  with(patch: Partial<Pick<WorkspaceSale, 'held' | 'closedFrom' | 'closedAt' | 'archivedAt'>>): WorkspaceSale {
    return new WorkspaceSale(this.sellerSiteId, this.ownerUserId, this.buyerUserId, patch.held ?? this.held, patch.closedFrom ?? this.closedFrom, patch.closedAt ?? this.closedAt, patch.archivedAt ?? this.archivedAt);
  }

  async write(db: any, workspaceId: string): Promise<void> {
    await WorkspaceSale.writeJson(db, workspaceId, WorkspaceSale.SALE_KEY, { sellerSiteId: this.sellerSiteId, ownerUserId: this.ownerUserId, buyerUserId: this.buyerUserId, held: this.held, ...(this.closedFrom ? { closedFrom: this.closedFrom } : {}), ...(this.closedAt ? { closedAt: this.closedAt } : {}), ...(this.archivedAt ? { archivedAt: this.archivedAt } : {}) });
  }

  /** Nobody sells to this workspace any more: it runs on its owner's own server. What its plan gave it stays. */
  static async end(db: any, workspaceId: string): Promise<void> {
    await db.withTenant(workspaceId, () => db.delete(SystemConstants.TABLE.META, { key: WorkspaceSale.SALE_KEY }));
  }

  /** The plan granted to this workspace, or null when its seller has granted none. */
  static async readPlan(db: any, workspaceId: string): Promise<IWorkspacePlanGrant | null> {
    const value = await WorkspaceSale.readJson(db, workspaceId, WorkspaceSale.PLAN_KEY);
    const slug = CoercionUtils.toString(value?.plan?.slug).trim();
    if (!slug) return null;
    const limits: Record<string, number> = {};
    for (const [key, amount] of Object.entries(CoercionUtils.toObject(value?.limits))) {
      const number = Number(amount);
      if (key && Number.isFinite(number) && number >= 0) limits[key] = Math.floor(number);
    }
    return { plan: { slug, name: CoercionUtils.toString(value?.plan?.name) }, limits, upgradeUrl: CoercionUtils.toString(value?.upgradeUrl), attribution: CoercionUtils.toString(value?.attribution), details: WorkspaceSale.details(value?.details) };
  }

  /** The selling site's plan details as given, when they are an object small enough to keep; else none. */
  static details(value: unknown): Record<string, unknown> {
    const details = CoercionUtils.toObject(value);
    return JSON.stringify(details).length <= WorkspaceSale.DETAILS_MAX ? details : {};
  }

  static async writePlan(db: any, workspaceId: string, grant: IWorkspacePlanGrant | null): Promise<void> {
    if (!grant) {
      await db.withTenant(workspaceId, () => db.delete(SystemConstants.TABLE.META, { key: WorkspaceSale.PLAN_KEY }));
      return;
    }
    await WorkspaceSale.writeJson(db, workspaceId, WorkspaceSale.PLAN_KEY, { ...grant, grantedAt: new Date().toISOString() });
  }

  private static async readJson(db: any, workspaceId: string, key: string): Promise<any> {
    const row = await db.withTenant(workspaceId, () => db.findOne(SystemConstants.TABLE.META, { key })).catch(() => null);
    try { return row?.value ? JSON.parse(String(row.value)) : null; } catch { return null; }
  }

  private static async writeJson(db: any, workspaceId: string, key: string, value: unknown): Promise<void> {
    const json = JSON.stringify(value);
    await db.withTenant(workspaceId, async () => {
      if (await db.findOne(SystemConstants.TABLE.META, { key })) await db.update(SystemConstants.TABLE.META, { key }, { value: json, updated_at: new Date() });
      else await db.insert(SystemConstants.TABLE.META, { key, value: json, updated_at: new Date() });
    });
  }
}
