import { ApiVersionUtils } from '@core/api-version';
import { ApplicationUrlUtils } from '@core/utils/application-url-utils';
import { Logger } from '@core/logging';
import { RequestContextUtils } from '@core/context/request-context';
import { TenantMode } from '@core/tenant/tenant-mode';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { TenantHostRole } from '@core/tenant/tenant-host-role';
import { TenantRecord } from '@core/tenant/tenant-record';
import { SitePublicAddress } from '@core/tenant/site-public-address';
import { ConsoleMountUtils } from '@core/utils/console-mount-utils';
import { CustomerConsole } from '@core/tenant/customer-console';
import { SoldSiteConsole } from '@core/tenant/sold-site-console';
import { SoldWorkspaceShortAddress } from '@core/tenant/sold-workspace-short-address';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * The absolute base URL of the SITE this code is running for.
 *
 * Every link the platform puts in an email was built from the deployment's own configured URL — the
 * PLATFORM's host, which carries no tenant. A recipient clicking one lands on a host where tenancy
 * cannot resolve them, and the link 404s. That is one bug in every plugin that mails a link, not one
 * bug per plugin, so it is answered here rather than in any of them.
 *
 * WHERE THE SCHEME COMES FROM. A tenant record holds hosts, never a scheme, and local development
 * serves `http://` where production serves `https://`. So the scheme is taken from the address this deployment already
 * declares for that same app — if the operator configured `https://console.example.com`, this
 * installation speaks https, and so do its sites.
 *
 * WHEN IT CANNOT ANSWER (no site bound, a single-site deployment, no host, no scheme) it returns the
 * platform's configured URL: a relative link in an email is worse than a link to the platform.
 */
export class SiteBaseUrl {
  private static readonly logger = new Logger({ namespace: 'site-base-url' });
  private static database: unknown = null;

  /** Wire the database once it is up, exactly as the settings accessors are. */
  static registerDatabase(db: unknown): void {
    SiteBaseUrl.database = db;
  }

  /** For tests, between cases. */
  static reset(): void {
    SiteBaseUrl.database = null;
  }

  /**
   * The base URL for `app` — `ApplicationUrlUtils.FRONTEND_APP` or `API_APP` — as the current site.
   *
   * A clean base with no trailing slash, like {@link ApplicationUrlUtils.readAppBaseUrlFromEnvironment}.
   */
  static async forCurrentSite(app: string): Promise<string> {
    const platform = ApplicationUrlUtils.readAppBaseUrlFromEnvironment(app);
    const tenantId = String(RequestContextUtils.getTenantId() ?? '').trim();
    return (await SiteBaseUrl.forSite(tenantId, app)) || platform;
  }

  /**
   * The base URL of the site `tenantId`, or '' when it cannot be answered.
   *
   * Unlike {@link forCurrentSite} there is NO fallback: a caller that SHOWS the address must not print
   * the platform's host as the site's. */
  static async forSite(tenantId: string, app: string): Promise<string> {
    const id = String(tenantId ?? '').trim();
    if (!TenantMode.isEnabled() || !id || !SiteBaseUrl.database) return '';

    // A scheme is the one thing a tenant record cannot supply: with none declared there is no answer.
    const scheme = SiteBaseUrl.declaredScheme(app);
    if (!scheme) return '';

    try {
      const resolver = TenantResolverService.shared(SiteBaseUrl.database);
      const tenant = await resolver.resolveById(id);
      const shared = app === ApplicationUrlUtils.ADMIN_APP ? await SoldSiteConsole.hostOf(SiteBaseUrl.database, resolver, tenant) : '';
      const shown = SiteBaseUrl.shownAt(tenant, app);
      const host = shared || shown?.host || SiteBaseUrl.hostFor(tenant, app);
      return host ? `${scheme}://${host}${SiteBaseUrl.declaredPort(app, host)}${shown?.path ?? ''}` : '';
    } catch (error: unknown) {
      SiteBaseUrl.logger.warn(`Could not resolve the base URL for site "${id}". ${error instanceof Error ? error.message : String(error)}`);
      return '';
    }
  }

  /**
   * The absolute address of an api endpoint for the current site — `apiPath` as `ApiPathUtils` builds
   * it (`/api/plugins/<slug>/...`).
   *
   * A host DECLARED to be the api serves the api at its root (the gateway puts the base path back), so
   * there the base path is left out: `https://api.example.com/plugins/<slug>/...`. That is a site's
   * `api` host, or the platform's own api address when it is a host of its own — the one place a
   * platform-wide integration (an OAuth redirect, a webhook) is registered with no site bound. Anywhere
   * else the api lives under the base path on that app's origin, and the address keeps it. '' when this
   * deployment declares no api address at all: a relative webhook URL is no address.
   */
  static async apiUrlForCurrentSite(apiPath: string): Promise<string> {
    const tenantId = String(RequestContextUtils.getTenantId() ?? '').trim();
    const scheme = SiteBaseUrl.declaredScheme(ApplicationUrlUtils.API_APP);
    const siteApiHost = await SiteBaseUrl.declaredApiHost(tenantId);
    if (scheme && siteApiHost) return ApplicationUrlUtils.joinApiPath(`${scheme}://${siteApiHost}`, SiteBaseUrl.atApiRoot(apiPath));
    const site = await SiteBaseUrl.forSite(tenantId, ApplicationUrlUtils.API_APP);
    if (site) return ApplicationUrlUtils.joinApiPath(site, apiPath);

    const platform = SiteBaseUrl.originOf(ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.API_APP));
    if (!platform) return '';
    const shared = [ApplicationUrlUtils.ADMIN_APP, ApplicationUrlUtils.FRONTEND_APP]
      .some((app) => SiteBaseUrl.originOf(ApplicationUrlUtils.readAppBaseUrlFromEnvironment(app)) === platform);
    return ApplicationUrlUtils.joinApiPath(platform, shared ? apiPath : SiteBaseUrl.atApiRoot(apiPath));
  }

  /**
   * `path` on the host the site `tenantId` DECLARES as its api (`https://api.example.com/auth/…`), or ''
   * when it declares none. Unlike {@link apiUrlForCurrentSite} there is no fallback: a caller asking for
   * the api host keeps its own address when the site has no such host.
   */
  static async apiHostUrl(tenantId: string, path = ''): Promise<string> {
    const scheme = SiteBaseUrl.declaredScheme(ApplicationUrlUtils.API_APP);
    const host = await SiteBaseUrl.declaredApiHost(String(tenantId ?? '').trim());
    if (!scheme || !host) return '';
    const origin = `${scheme}://${host}${SiteBaseUrl.declaredPort(ApplicationUrlUtils.API_APP, host)}`;
    return path ? `${origin}${SiteBaseUrl.atApiRoot(path)}` : origin;
  }

  /**
   * The absolute address of a short root path an extension claims (`/r/<code>`, ExtensionShortPaths) —
   * on the site's own storefront domain. People read these addresses in the messages a site sends, so they
   * carry the name the site is known by, never its `api.` host; the gateway answers a short address on every
   * host of the site. With no site bound it is the platform's api origin; '' when none is declared.
   */
  static async shortUrlForCurrentSite(path: string): Promise<string> {
    const sold = await SiteBaseUrl.soldWorkspaceShortUrl(path);
    if (sold !== null) return sold;
    const site = await SiteBaseUrl.forSite(String(RequestContextUtils.getTenantId() ?? '').trim(), ApplicationUrlUtils.FRONTEND_APP);
    const base = site || SiteBaseUrl.originOf(await SiteBaseUrl.apiUrlForCurrentSite('/'));
    return base ? ApplicationUrlUtils.joinApiPath(base, path) : '';
  }

  /**
   * A workspace sold through its seller's customers' console has no address of its own: its short addresses
   * go out on the seller's storefront domain, keyed (SoldWorkspaceShortAddress). Null for every other site.
   */
  private static async soldWorkspaceShortUrl(path: string): Promise<string | null> {
    const tenantId = String(RequestContextUtils.getTenantId() ?? '').trim();
    if (!TenantMode.isEnabled() || !tenantId || !SiteBaseUrl.database) return null;
    try {
      const resolver = TenantResolverService.shared(SiteBaseUrl.database);
      const seller = await SoldWorkspaceShortAddress.sellerOf(SiteBaseUrl.database, resolver, await resolver.resolveById(tenantId));
      if (!seller) return null;
      const origin = await SiteBaseUrl.forSite(seller.id, ApplicationUrlUtils.FRONTEND_APP);
      return origin ? ApplicationUrlUtils.joinApiPath(origin, SoldWorkspaceShortAddress.withKey(path, SoldWorkspaceShortAddress.keyOf(tenantId))) : '';
    } catch (error: unknown) {
      SiteBaseUrl.logger.warn(`Could not resolve the seller of workspace "${tenantId}". ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  /** The first host the site declares for the api, or '' — the primary-host fallback is not one. */
  private static async declaredApiHost(tenantId: string): Promise<string> {
    if (!TenantMode.isEnabled() || !tenantId || !SiteBaseUrl.database) return '';
    try {
      const tenant = await TenantResolverService.shared(SiteBaseUrl.database).resolveById(tenantId);
      return tenant?.apiHosts?.()[0] ?? '';
    } catch (error: unknown) {
      SiteBaseUrl.logger.warn(`Could not resolve the api host for site "${tenantId}". ${error instanceof Error ? error.message : String(error)}`);
      return '';
    }
  }

  /** `/api/plugins/x` → `/plugins/x`: the same endpoint, as a host that is the api serves it. */
  private static atApiRoot(apiPath: string): string {
    const base = ApiVersionUtils.API_BASE_PATH.replace(/\/+$/, '');
    const path = `/${String(apiPath ?? '').trim().replace(/^\/+/, '')}`;
    if (!base || (path !== base && !path.startsWith(`${base}/`))) return path;
    return path.slice(base.length) || '/';
  }

  /**
   * `origin` when it is a console of THIS deployment the site may be operated from, otherwise ''.
   *
   * The browser reports which console an operator is on, and a round trip that leaves the console (an
   * OAuth dialog) returns there. A header is the caller's to write, so it is only believed when it names a
   * console the platform declares: its own, a host of the site or of a workspace, or the customers' console
   * of the site that sold this workspace (which has none of its own). Anything else is an open redirect.
   */
  static async consoleOrigin(origin: string, tenantId: string): Promise<string> {
    let url: URL;
    try { url = new URL(String(origin ?? '').trim()); } catch { return ''; }
    const candidate = url.origin.toLowerCase();
    const platform = ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.ADMIN_APP);
    if (platform && SiteBaseUrl.originOf(platform) === candidate) return url.origin;

    const id = String(tenantId ?? '').trim();
    const scheme = SiteBaseUrl.declaredScheme(ApplicationUrlUtils.ADMIN_APP);
    if (!TenantMode.isEnabled() || !id || !SiteBaseUrl.database || url.protocol !== `${scheme}:`) return '';
    try {
      const resolver = TenantResolverService.shared(SiteBaseUrl.database);
      const owner = await resolver.resolveByHost(url.host) ?? await resolver.resolveByHost(url.hostname);
      if (owner && (owner.id === id || owner.isWorkspace)) return url.origin;
      return owner?.roleFor(url.hostname) === TenantHostRole.CUSTOMER_CONSOLE && await WorkspaceSale.soldBy(SiteBaseUrl.database, id, await CustomerConsole.sellersOf(resolver, owner)) ? url.origin : '';
    } catch (error: unknown) {
      SiteBaseUrl.logger.warn(`Could not check the console origin for site "${id}". ${error instanceof Error ? error.message : String(error)}`);
      return '';
    }
  }

  /**
   * The path the site `tenantId` serves its console on at `origin` (`/admin`), or '' when the console
   * there is at the root.
   *
   * A site's "Console path" puts its console on its own storefront hosts (`shop.example.com/admin`).
   * An address the console must come back to from outside — the end of an OAuth dialog — has to name
   * that path: without it the browser lands on the storefront, which neither shows the console nor
   * carries its session. A host declared as the console, a workspace's host and the platform's own
   * console serve it at the root.
   */
  static async consoleMount(origin: string, tenantId: string): Promise<string> {
    let url: URL;
    try { url = new URL(String(origin ?? '').trim()); } catch { return ''; }
    const id = String(tenantId ?? '').trim();
    if (!TenantMode.isEnabled() || !id || !SiteBaseUrl.database) return '';
    try {
      const owner = await TenantResolverService.shared(SiteBaseUrl.database).resolveByHost(url.hostname);
      if (!owner || owner.id !== id || owner.isWorkspace || owner.roleFor(url.hostname) !== TenantHostRole.STOREFRONT) return '';
      return ConsoleMountUtils.sanitize(owner.consolePath);
    } catch (error: unknown) {
      SiteBaseUrl.logger.warn(`Could not read the console path for site "${id}". ${error instanceof Error ? error.message : String(error)}`);
      return '';
    }
  }

  /** The address of a site shown under a path of another site: its pages and its api are reached there. */
  private static shownAt(tenant: TenantRecord | null, app: string): SitePublicAddress | null {
    return app === ApplicationUrlUtils.ADMIN_APP || (app === ApplicationUrlUtils.API_APP && tenant?.apiHosts?.().length) ? null : tenant?.publicAddress ?? null;
  }

  /**
   * The host to address this site by, for this app.
   *
   * Each app is reached on a host DECLARED to serve it. The api on a host whose role is `api`,
   * because that is the host the gateway sends to the api — a link to the site's own domain would
   * arrive at the FRONTEND. The storefront on a host whose role is `storefront`: a site may declare
   * its primary host as its console. The console on a host whose role is `admin`, for the same reason.
   * With no host declared for the app the primary host is the answer.
   */
  private static hostFor(
    tenant: { primaryHost?: string; apiHosts?: () => string[]; adminHosts?: () => string[]; storefrontHosts?: () => string[] } | null,
    app: string,
  ): string {
    if (!tenant) return '';
    const declared = app === ApplicationUrlUtils.API_APP ? tenant.apiHosts?.()
      : app === ApplicationUrlUtils.ADMIN_APP ? tenant.adminHosts?.()
        : tenant.storefrontHosts?.();
    return (declared ?? [])[0] || String(tenant.primaryHost ?? '').trim();
  }

  /**
   * The scheme this installation declares: the app's own configured URL first, then any other app's.
   *
   * A multi-site platform has no single storefront address, so its frontend URL is often left unset
   * while the console and the api are configured. Reading only the frontend then answered nothing for
   * every site — canonical links went relative and emailed links fell back to nothing — although the
   * deployment had plainly declared `https` twice. The apps sit behind one gateway and one set of
   * certificates, so a scheme declared for any of them is the scheme of all of them. Still nothing is
   * guessed: with no URL declared anywhere, there is no answer.
   */
  private static declaredScheme(app: string): string {
    const apps = [app, ApplicationUrlUtils.FRONTEND_APP, ApplicationUrlUtils.API_APP, ApplicationUrlUtils.ADMIN_APP];
    for (const candidate of apps) {
      const scheme = SiteBaseUrl.schemeOf(ApplicationUrlUtils.readAppBaseUrlFromEnvironment(candidate));
      if (scheme) return scheme;
    }
    return '';
  }

  /**
   * `:8200` when the address this deployment declares for the app carries a port and the site's host does not.
   * A tenant record holds hosts, never a port: a deployment reached on a port of its own (a stack, a dev
   * machine) is reached on it by every site, and a link without it opens nothing. The default port adds none.
   */
  private static declaredPort(app: string, host: string): string {
    if (/:\d+$/.test(host)) return '';
    const apps = [app, ApplicationUrlUtils.FRONTEND_APP, ApplicationUrlUtils.API_APP, ApplicationUrlUtils.ADMIN_APP];
    for (const candidate of apps) {
      try {
        const port = new URL(ApplicationUrlUtils.readAppBaseUrlFromEnvironment(candidate)).port;
        if (port) return `:${port}`;
      } catch { /* no address declared for this app */ }
    }
    return '';
  }

  /** `https://console.example.com` out of a configured base URL, or ''. */
  private static originOf(baseUrl: string): string {
    try { return new URL(baseUrl).origin.toLowerCase(); } catch { return ''; }
  }

  /** `https` out of `https://console.example.com`, or '' when there is nothing to read it from. */
  private static schemeOf(baseUrl: string): string {
    const match = /^([a-z][a-z0-9+.-]*):\/\//i.exec(String(baseUrl ?? '').trim());
    return match ? match[1].toLowerCase() : '';
  }
}
