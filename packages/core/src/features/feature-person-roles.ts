import { NamingStrategy } from '@fromcode119/database';
import { SystemConstants } from '@core/constants/system.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { TenantMembership } from '@core/tenant/tenant-membership';
import { TenantMode } from '@core/tenant/tenant-mode';
import { StringUtils } from '@core/utils/string-utils';

/** The roles an account holds on the site being served: its membership's there, or its own on a single-site install. */
export class FeaturePersonRoles {
  constructor(private readonly db: any) {}

  async of(userId: string): Promise<string[]> {
    if (TenantMode.isEnabled()) {
      const site = String(RequestContextUtils.getTenantId() ?? '').trim();
      const row = site ? await this.db.findOne(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { user_id: userId, tenant_id: site }) : null;
      const membership = row ? TenantMembership.from(row) : null;
      return membership?.isActive ? StringUtils.normalizeSlugList(membership.roles) : [];
    }
    const id = Number(userId);
    if (!Number.isFinite(id)) return [];
    const [user, assigned] = await Promise.all([
      this.db.findOne(SystemConstants.TABLE.USERS, { id }),
      this.db.find(SystemConstants.TABLE.USERS_ROLES, { where: { userId: id } }),
    ]);
    return StringUtils.normalizeSlugList([
      ...StringUtils.normalizeSlugList(user?.roles),
      ...(assigned ?? []).map((row: Record<string, unknown>) => (NamingStrategy.denormalizeRecord(row) as Record<string, unknown>)?.roleSlug),
    ]);
  }
}
