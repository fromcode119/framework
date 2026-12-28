import { IDatabaseManager } from '@fromcode119/database';
import { SystemConstants } from '@core/constants/system.constants';
import { ISettingWrite } from '@core/settings/interfaces/setting-write.interface';
import { ProcessSignals } from '@core/signals/process-signals';
import { ProcessSignal } from '@core/signals/enums/process-signal.enum';
import { ApplicationDomainSettingsUtils } from '@core/utils/application-domain-settings-utils';

/**
 * The stored settings that name addresses beside the sites' own hosts: the trusted domains
 * (`domain_aliases`) and the platform domain (`platform_domain`).
 *
 * Both decide which origins the api answers with credentials. With sites, the platform's copies have no
 * control in the admin, so an address taken off a site stayed trusted there after it pointed elsewhere.
 */
export class ServedAddressSettings {
  private static readonly PLATFORM_URLS = [
    SystemConstants.META_KEY.ADMIN_URL,
    SystemConstants.META_KEY.API_URL,
    SystemConstants.META_KEY.SITE_URL,
    SystemConstants.META_KEY.FRONTEND_URL,
  ];

  constructor(private readonly db: IDatabaseManager) {}

  /**
   * Forgets addresses a site no longer has: in its own settings unless it still serves them, and in the
   * platform's unless any site or the platform itself does. `siteId` is null for a site being removed,
   * whose own settings go with it.
   */
  async forget(gone: readonly string[], siteId: string | null, siteHosts: readonly string[], allHosts: readonly string[]): Promise<void> {
    if (!gone.length) return;
    // A root domain kept earlier for a host below it goes when the last such host does.
    const isGone = (domain: string) => ServedAddressSettings.covers(domain, gone);
    const writes: ISettingWrite[] = [];
    if (siteId) {
      writes.push(...await this.db.withTenant(siteId, () => this.drop(siteId, (domain) => isGone(domain) && !ServedAddressSettings.covers(domain, siteHosts))));
    }
    writes.push(...await this.dropFromPlatform(allHosts, isGone));
    if (writes.length) ProcessSignals.announce(ProcessSignal.SETTINGS_WRITTEN, { keys: [...new Set(writes.map((write) => write.key))], writes });
  }

  /** Drops from the platform's settings every matching address that neither a site nor the platform serves. */
  async dropFromPlatform(allHosts: readonly string[], matches: (domain: string) => boolean = () => true): Promise<ISettingWrite[]> {
    return this.db.withPlatformAdmin(async () => {
      const served = [...allHosts];
      for (const key of ServedAddressSettings.PLATFORM_URLS) {
        const host = ApplicationDomainSettingsUtils.normalizeHostname((await this.row(key, null))?.value);
        if (host) served.push(host);
      }
      return this.drop(null, (domain) => matches(domain) && !ServedAddressSettings.covers(domain, served));
    });
  }

  /** Clears a site's own platform domain when the site does not serve it; no screen shows that setting. */
  async dropSitePlatformDomain(siteId: string, siteHosts: readonly string[]): Promise<void> {
    await this.dropPlatformDomain(siteId, (domain) => !ServedAddressSettings.covers(domain, siteHosts));
  }

  /** A trusted domain also trusts what is under it, so a root domain stays while any served host is below it. */
  static covers(domain: string, hosts: readonly string[]): boolean {
    return hosts.some((host) => host === domain || host.endsWith(`.${domain}`));
  }

  private async drop(tenantId: string | null, isStale: (domain: string) => boolean): Promise<ISettingWrite[]> {
    const writes = await this.dropPlatformDomain(tenantId, isStale);
    const key = SystemConstants.META_KEY.DOMAIN_ALIASES;
    const aliases = ApplicationDomainSettingsUtils.parseDomainAliases((await this.row(key, tenantId))?.value);
    const kept = aliases.filter((alias) => !isStale(alias));
    if (kept.length < aliases.length) writes.push(await this.write(key, JSON.stringify(kept), tenantId));
    return writes;
  }

  private async dropPlatformDomain(tenantId: string | null, isStale: (domain: string) => boolean): Promise<ISettingWrite[]> {
    const key = SystemConstants.META_KEY.PLATFORM_DOMAIN;
    const domain = ApplicationDomainSettingsUtils.normalizeHostname((await this.row(key, tenantId))?.value);
    return domain && isStale(domain) ? [await this.write(key, '', tenantId)] : [];
  }

  /** The row of exactly this owner: a site also sees the platform's beside its own. Null renders `IS NULL`. */
  private row(key: string, tenantId: string | null): Promise<any> {
    return this.db.findOne(SystemConstants.TABLE.META, { key, tenant_id: tenantId });
  }

  /** Emptied, never deleted: the settings cache keeps the last value of a row that disappears. */
  private async write(key: string, value: string, tenantId: string | null): Promise<ISettingWrite> {
    await this.db.update(SystemConstants.TABLE.META, { key, tenant_id: tenantId }, { value, updated_at: new Date() });
    return { key, tenantId };
  }
}
