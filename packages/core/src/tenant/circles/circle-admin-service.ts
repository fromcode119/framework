import { CoercionUtils } from '@core/utils/coercion-utils';
import { SystemConstants } from '@core/constants/system.constants';
import { TenantMembershipService } from '@core/tenant/tenant-membership-service';
import { MembershipAccountScope } from '@core/tenant/accounts/membership-account-scope';
import { AccountScope } from '@core/tenant/accounts/account-scope';
import { CircleAdmin } from '@core/tenant/circles/circle-admin';
import { SiteCircleError } from '@core/tenant/circles/site-circle-error';
import type { TenantRegistryService } from '@core/tenant/provisioning/tenant-registry-service';

/**
 * Administrators of a whole circle: each is an administrator of every site in it, the ones added
 * later included. The role is carried by ordinary site memberships, so everything that asks what an
 * account may do on a site answers without knowing about circles.
 */
export class CircleAdminService {
  private static readonly ROLE = 'admin';
  private readonly memberships: TenantMembershipService;

  constructor(private readonly db: any, private readonly tenants: TenantRegistryService) {
    this.memberships = new TenantMembershipService(db);
  }

  async list(circleId: string): Promise<CircleAdmin[]> {
    const admins: CircleAdmin[] = [];
    for (const row of await this.rows(SystemConstants.TABLE.CIRCLE_ADMINS, { circle_id: circleId })) {
      const userId = CoercionUtils.toString(row.user_id);
      const account = await this.db.findOne(SystemConstants.TABLE.USERS, { id: Number(userId) });
      if (account) admins.push(new CircleAdmin(userId, CoercionUtils.toString(account.email)));
    }
    return admins.sort((a, b) => a.email.localeCompare(b.email));
  }

  /** The circle's own account with that email, else the console's. */
  async add(circleId: string, email: string): Promise<void> {
    if (!(await this.db.findOne(SystemConstants.TABLE.SITE_CIRCLES, { id: circleId }))) throw new SiteCircleError('This circle does not exist.', 404);
    const key = CoercionUtils.toKey(email);
    const account = await this.db.findOne(SystemConstants.TABLE.USERS, { email: key, account_scope: `circle:${circleId}` })
      ?? await this.db.findOne(SystemConstants.TABLE.USERS, { email: key, account_scope: AccountScope.CONSOLE });
    if (!account) throw new SiteCircleError(`No account with the email "${key}" exists for this circle or the console. Create the account first.`, 400);
    const userId = CoercionUtils.toString(account.id);
    if ((await this.list(circleId)).some((admin) => admin.userId === userId)) return;
    await this.ensureMayAdminister([userId], await this.siteIds(circleId));
    await this.db.insert(SystemConstants.TABLE.CIRCLE_ADMINS, { circle_id: circleId, user_id: userId });
    await this.sync(circleId);
  }

  async remove(circleId: string, userId: string): Promise<void> {
    await this.db.delete(SystemConstants.TABLE.CIRCLE_ADMINS, { circle_id: circleId, user_id: userId });
    await this.sync(circleId);
  }

  /** Takes the role from everyone: the circle is being deleted. */
  async removeAll(circleId: string): Promise<void> {
    await this.db.delete(SystemConstants.TABLE.CIRCLE_ADMINS, { circle_id: circleId });
    await this.sync(circleId);
  }

  /** Refuses, before anything is written, a site the circle's administrators could not join. */
  async ensureMayJoinSites(circleId: string, siteIds: string[]): Promise<void> {
    await this.ensureMayAdminister((await this.list(circleId)).map((admin) => admin.userId), siteIds);
  }

  /** Brings the memberships to what the circle's administrators and sites are now. */
  async sync(circleId: string): Promise<void> {
    const admins = (await this.list(circleId)).map((admin) => admin.userId);
    const sites = await this.siteIds(circleId);
    const grants = await this.rows(SystemConstants.TABLE.CIRCLE_ADMIN_GRANTS, { circle_id: circleId });
    const held = new Set(grants.map((grant) => `${grant.user_id} ${grant.site_id}`));
    for (const grant of grants) {
      const userId = CoercionUtils.toString(grant.user_id);
      const siteId = CoercionUtils.toString(grant.site_id);
      if (!admins.includes(userId) || !sites.includes(siteId)) await this.takeBack(circleId, userId, siteId, grant);
    }
    for (const userId of admins) {
      for (const siteId of sites.filter((site) => !held.has(`${userId} ${site}`))) await this.give(circleId, userId, siteId);
    }
  }

  private async give(circleId: string, userId: string, siteId: string): Promise<void> {
    const roles = await this.memberships.rolesForMembership(userId, siteId);
    const admin = roles?.includes(CircleAdminService.ROLE) === true;
    await this.db.insert(SystemConstants.TABLE.CIRCLE_ADMIN_GRANTS, {
      circle_id: circleId, user_id: userId, site_id: siteId, was_member: roles ? 'yes' : 'no', was_admin: admin ? 'yes' : 'no',
    });
    await this.memberships.grant(userId, siteId, admin ? roles! : [...(roles ?? []), CircleAdminService.ROLE]);
  }

  /** Removes only what `give` added: roles the site has granted since stay. */
  private async takeBack(circleId: string, userId: string, siteId: string, grant: Record<string, unknown>): Promise<void> {
    const roles = await this.memberships.rolesForMembership(userId, siteId);
    if (roles && grant.was_admin !== 'yes') {
      const kept = roles.filter((role) => role !== CircleAdminService.ROLE);
      if (!kept.length && grant.was_member !== 'yes') await this.memberships.revoke(userId, siteId);
      else await this.memberships.grant(userId, siteId, kept);
    }
    await this.db.delete(SystemConstants.TABLE.CIRCLE_ADMIN_GRANTS, { circle_id: circleId, user_id: userId, site_id: siteId });
  }

  private async ensureMayAdminister(userIds: string[], siteIds: string[]): Promise<void> {
    const account = new MembershipAccountScope(this.db);
    for (const userId of userIds) {
      for (const siteId of siteIds) {
        await account.ensureMayJoin(userId, siteId, true).catch((error: Error) => { throw new SiteCircleError(error.message, 409); });
      }
    }
  }

  private async siteIds(circleId: string): Promise<string[]> {
    return (await this.tenants.list()).filter((site) => site.circleId === circleId).map((site) => site.id);
  }

  private async rows(table: string, where: Record<string, unknown>): Promise<Array<Record<string, unknown>>> {
    return (await this.db.find(table, { where, limit: 0 })) ?? [];
  }
}
