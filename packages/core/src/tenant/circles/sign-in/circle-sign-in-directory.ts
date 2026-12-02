import { CoercionUtils } from '@core/utils/coercion-utils';
import { SystemConstants } from '@core/constants/system.constants';
import { TenantMode } from '@core/tenant/tenant-mode';
import { CircleSignIn } from '@core/tenant/circles/sign-in/circle-sign-in';
import { CircleSignInSettings } from '@core/tenant/circles/sign-in/circle-sign-in-settings';
import type { TenantRegistryService } from '@core/tenant/provisioning/tenant-registry-service';

/**
 * Whether a site shares a sign-in, and with whom. A circle shares one only while at least two of its
 * sites are open to the public and the site holding the sign-in is one of them.
 */
export class CircleSignInDirectory {
  constructor(private readonly db: any, private readonly tenants: TenantRegistryService) {}

  async forSite(siteId: string): Promise<CircleSignIn | null> {
    if (!TenantMode.isEnabled() || !siteId) return null;
    const all = await this.tenants.list();
    const site = all.find((entry) => entry.id === siteId);
    if (!site?.circleId || !site.isReadable) return null;
    const members = all.filter((entry) => entry.circleId === site.circleId);
    const open = members.filter((entry) => entry.isReadable && entry.primaryHost);
    if (open.length < 2) return null;
    const row = await this.db.findOne(SystemConstants.TABLE.SITE_CIRCLES, { id: site.circleId });
    if (!row) return null;
    const settings = CircleSignInSettings.fromRow(row, members.map((entry) => CoercionUtils.toString(entry.id)));
    const hub = open.find((entry) => entry.id === settings.siteId);
    return hub ? new CircleSignIn(site.circleId, settings, site, hub, open) : null;
  }
}
