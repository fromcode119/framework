import { Logger } from '@core/logging';
import { SettingSource } from '@core/settings/enums/setting-source.enum';
import { SystemConstants } from '@core/constants/system.constants';
import { IntegrationCoreRefreshService } from '@core/integrations/integration-core-refresh-service';
import { TenantEmailPolicy } from '@core/integrations/tenant-email-policy';
import { UnconfiguredTenantEmailDriver } from '@core/integrations/unconfigured-tenant-email-driver';
import { PlatformMailUnavailableEmailDriver } from '@core/integrations/platform-mail-unavailable-email-driver';
import { SellerEmailDriver } from '@core/integrations/seller-email-driver';
import { IEmailDriver } from '@fromcode119/email';
import { NonProductionEmailDriver } from '@core/integrations/non-production-email-driver';
import { SiteSenderEmailDriver } from '@core/integrations/site-sender-email-driver';
import { TenantEnvironmentGate } from '@core/tenant/tenant-environment-gate';
import { AuditManager } from '@core/security/audit-manager';
import { RequestContextUtils } from '@core/context/request-context';
import { EmailDeliveryRoute } from '@core/integrations/enums/email-delivery-route.enum';

/**
 * Resolving ONE site's copy of a core integration, and remembering it.
 *
 * Every read here runs on the request's own tenant-bound connection, so `IntegrationCoreRefreshService`
 * sees that site's stored configuration and nobody else's. There is no tenant id passed down into the
 * query and therefore no way to read across — the isolation is the connection's, not a filter's, which
 * is why a bug here cannot quietly widen into a cross-site leak.
 *
 * Split out of `IntegrationManager` to bring it under the 300-line limit. The seam is real rather than
 * arbitrary: the manager owns the PLATFORM instances and the wrapping, this owns per-site resolution
 * and the cache those wrappers call into.
 */
export class IntegrationTenantResolver {
  /**
   * The platform's mail, as the manager resolved it with NO tenant bound. A site that opted into the
   * platform's server is handed this. Resolving it again from inside the site's scope cannot work: the
   * platform's rows are not visible on a site's connection, so that resolution always came back as the
   * mock and every opted-in site was told the platform had no mail server.
   */
  private platformMail: { email: IEmailDriver | null; resolved: unknown; sender: { address: string; name: string } } = {
    email: null,
    resolved: null,
    sender: { address: '', name: '' },
  };

  /**
   * The manager's OWN instance map, shared rather than duplicated.
   *
   * Keys are `<tenantId>::<type>` on both sides, and the manager's generic `get()` path reads and
   * writes the same entries these methods do. Two maps would mean a site's storage could be dropped
   * from one and survive in the other, which is the kind of half-invalidation that shows up as one
   * request in fifty using stale configuration.
   */
  constructor(
    private readonly db: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    private readonly coreRefresh: IntegrationCoreRefreshService,
    private readonly logger: Logger,
    private readonly instances: Map<string, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
  ) {}

  /** Called by the manager each time it resolves the platform's mail, with no tenant in scope. */
  usePlatformMail(email: IEmailDriver, resolved: unknown, sender: { address: string; name: string }): void {
    this.platformMail = { email, resolved, sender };
  }

  /** The sender the platform's mail server is configured with — the one an opted-in site's mail goes out as. */
  platformSender(): { address: string; name: string } {
    return this.platformMail.sender;
  }

  /**
   * One tenant's instance of a core type, resolved once and kept beside its other integrations.
   */
  async instanceFor<T>(tenantId: string, type: string, resolve: () => Promise<T>): Promise<T> {
    const key = `${tenantId}::${type}`;
    const cached = this.instances.get(key);
    if (cached) return cached as T;
    const instance = await resolve();
    this.instances.set(key, instance);
    return instance;
  }

  /**
   * That tenant's own email driver, resolved on first send and kept beside its other integrations.
   *
   * `source` is the load-bearing part. STORED means this site configured its own mail. Anything else
   * means resolution fell through to the platform's environment or to `mock`, and the site would have
   * been sending on the platform's server — or reporting delivery while dropping the message — with
   * nothing saying so. That now needs the site's explicit consent, and without it the send fails.
   */
  async emailFor(tenantId: string): Promise<IEmailDriver> {
    const key = `${tenantId}::email`;
    const cached = this.instances.get(key) as IEmailDriver | undefined;
    if (cached) return cached;
    const { email, resolved } = await this.coreRefresh.refreshEmail(true);
    const route = await this.emailRoute(resolved?.source, tenantId);
    const seller = route === EmailDeliveryRoute.SELLER ? await SellerEmailDriver.sellerOf(this.db, tenantId) : null;
    const resolvedDriver = route === EmailDeliveryRoute.OWN ? email
      : seller ? new SellerEmailDriver(this.db, seller, (siteId) => this.emailFor(siteId))
        : await this.asSite(this.platformSenderOrRefusal(tenantId, route), route);
    // Wrapped, always — the wrapper decides per SEND, not here. A non-production site must stop
    // sending the moment an operator says so, and this driver is cached for the life of the tenant's
    // integrations, so a decision taken at resolve time would outlive the switch that changed it.
    const driver = new NonProductionEmailDriver(resolvedDriver, new TenantEnvironmentGate(this.db, new AuditManager(this.db)));
    // Not kept for a sold workspace: its plan can end, and nothing would tell a kept driver.
    if (!seller) this.instances.set(key, driver);
    return driver;
  }

  /**
   * Resolves ONE type for ONE site, for `IntegrationTenantAccess.warm` — the call the request binder
   * makes, inside that site's connection scope, before any plugin code runs.
   *
   * Returning `undefined` for an unknown type is deliberate: only these four are warmed eagerly, and
   * anything else is resolved on demand through the manager's generic `get()`.
   */
  async warmOne(tenantId: string, type: string): Promise<unknown> {
    if (type === 'email') return this.emailFor(tenantId);
    if (type === 'storage') return this.instanceFor(tenantId, 'storage', () => this.coreRefresh.refreshStorage(true).then((r) => r.storage));
    if (type === 'cache') return this.instanceFor(tenantId, 'cache', () => this.coreRefresh.refreshCache(true).then((r) => r.cache));
    if (type === 'queue') return this.instanceFor(tenantId, 'queue', () => this.coreRefresh.refreshQueue(true).then((r) => r.queue));
    return undefined;
  }

  /**
   * Where this site's mail goes, from the `source` its email integration resolved with. The one
   * decision both the driver above and the integrations page's status line read, so the page can never
   * say a provider is in use while the site's mail is refused.
   *
   * The site is passed in: a request's integrations are warmed before its context names the site.
   *
   * `source` is compared by VALUE, not identity: `Enum` has no `equals`, and `toString()` returns the
   * value, so this holds whether it is the enum member the resolver sets or a string it survived as.
   */
  async emailRoute(source: unknown, tenantId: string): Promise<EmailDeliveryRoute> {
    if (String(source) === String(SettingSource.STORED)) return EmailDeliveryRoute.OWN;
    if (!(await TenantEmailPolicy.permitsPlatformSender(this.db))) {
      return (await SellerEmailDriver.sellerOf(this.db, tenantId)) ? EmailDeliveryRoute.SELLER : EmailDeliveryRoute.NONE;
    }
    // The platform's own "server" may be the mock, which reports every send as delivered and drops it.
    const { email, resolved } = this.platformMail;
    return !email || PlatformMailUnavailableEmailDriver.isMock(resolved)
      ? EmailDeliveryRoute.PLATFORM_UNAVAILABLE
      : EmailDeliveryRoute.PLATFORM;
  }

  /**
   * `route` for the integrations page: only email, and only inside a site — with no site bound, the
   * platform's own provider IS where its mail goes.
   */
  async routeFor(type: string, source: unknown): Promise<string | null> {
    const tenantId = RequestContextUtils.getTenantId();
    return type === 'email' && tenantId ? String(await this.emailRoute(source, tenantId)) : null;
  }

  /** The platform's server under this site's own From, when the site names one; the driver unchanged otherwise. */
  private async asSite(driver: IEmailDriver, route: EmailDeliveryRoute): Promise<IEmailDriver> {
    if (route !== EmailDeliveryRoute.PLATFORM) return driver;
    const sender = await TenantEmailPolicy.platformSenderFor(this.db);
    return sender ? new SiteSenderEmailDriver(driver, this.platformMail.sender.address, sender) : driver;
  }

  /** The platform's own driver when this site has opted in and the platform has a real one; a refusing driver otherwise. */
  private platformSenderOrRefusal(tenantId: string, route: EmailDeliveryRoute): IEmailDriver {
    if (route === EmailDeliveryRoute.PLATFORM_UNAVAILABLE) {
      // Handing the mock to a site that asked for real mail is the silent failure this method exists to avoid.
      this.logger.warn(
        `Site "${tenantId}" opted into the platform's mail server, but the platform has none configured `
        + '(its email integration is the mock driver). Its mail is refused rather than dropped.',
      );
      return new PlatformMailUnavailableEmailDriver(tenantId);
    }
    if (route === EmailDeliveryRoute.PLATFORM && this.platformMail.email) {
      this.logger.warn(
        `Site "${tenantId}" has no mail configuration of its own and is sending through the PLATFORM's `
        + 'mail server, under the platform\'s SPF, DKIM and sending reputation. It opted into this with '
        + `"${SystemConstants.META_KEY.EMAIL_PLATFORM_FALLBACK}".`,
      );
      return this.platformMail.email;
    }
    return new UnconfiguredTenantEmailDriver(tenantId);
  }
}
