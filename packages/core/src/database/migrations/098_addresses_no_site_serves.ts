import { BaseMigration, IDatabaseManager, IMigrationTenantScope, Sql } from '@fromcode119/database';
import { SystemConstants } from '@core/constants/system.constants';
import { TenantRecord } from '@core/tenant/tenant-record';
import { ServedAddressSettings } from '@core/tenant/provisioning/served-address-settings';

/**
 * Clears addresses no site serves from the settings that have no control once a platform has sites: the
 * platform's trusted domains and platform domain, and each site's platform domain.
 *
 * They are left from when the installation was a single site, or from an address taken off a site before
 * that also cleared them. A site's own trusted domains are on its General settings and are not touched.
 */
export class AddressesNoSiteServesMigration extends BaseMigration {
  readonly version = 98;
  readonly name = 'Addresses no site serves';
  /** Only values change, to ones the running release already reads. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager, _sql: typeof Sql, tenants: IMigrationTenantScope): Promise<void> {
    const hosts = new Map<string, string[]>();
    await tenants.forEachTenant(async (tenantId) => {
      if (!tenantId) return;
      const row = await db.withPlatformAdmin(() => db.findOne(SystemConstants.TABLE.TENANTS, { id: tenantId }));
      hosts.set(tenantId, row ? TenantRecord.from(row).hosts() : []);
    });
    // Without sites these settings are the installation's own, shown and edited in General settings.
    if (!hosts.size) return;

    const settings = new ServedAddressSettings(db);
    await tenants.forEachTenant((tenantId) => settings.dropSitePlatformDomain(tenantId, hosts.get(tenantId) ?? []));
    await settings.dropFromPlatform([...hosts.values()].flat());
  }
}
