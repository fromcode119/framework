import { ApiPathUtils, ApplicationUrlUtils, RequestSurfaceUtils, RouteConstants, SiteBaseUrl, SystemConstants, TenantHostRole, WorkspacePlanGrants, CustomerConsole } from '@fromcode119/core';
import { TenantRecord, TenantResolverService } from '@fromcode119/core';
import { RequestTenantService } from '@api/services/request/request-tenant-service';

/**
 * The tenant whose ADMIN host a request arrived on, or null.
 *
 * On such a host the host names the tenant — the session's claim does not get a say, and the
 * switcher is gone. The same candidates as storefront tenancy are tried, in the same trust order:
 * the Host (the admin app's own server-side calls, the gateway), then the browser's Origin/Referer
 * (the console's XHR reaches the api on the shared api host, carrying that domain as its Origin).
 *
 * WHICH HOSTS COUNT IS DECLARED, not inferred from the tenant's kind. This used to ask
 * `tenant.isWorkspace`, which was right while a console could only ever be a workspace's own domain.
 * Now a SITE can declare one of its hosts as its console, and that host has to pin the scope the
 * same way — otherwise it opens the admin and manages whatever the session happened to have
 * selected, which is a different site's data on a URL that names this one.
 *
 * A workspace's hosts still answer here with no configuration at all: `roleFor` falls back to the
 * tenant's kind, and a workspace's default IS admin. A storefront host, and the platform's own admin
 * host, resolve to nothing and the request falls back to the session-token rule.
 *
 * A site with a CONSOLE PATH serves its console on its storefront hosts too (`shop.example.com/admin`),
 * so there the console's own requests pin the site as well: the host is still the site's, only the
 * surface differs. The storefront's requests on the same host keep the session rule.
 */
export class WorkspaceHostService {
  constructor(private readonly tenants: TenantResolverService) {}

  async resolve(req: any): Promise<TenantRecord | null> {
    for (const host of RequestTenantService.hostCandidates(req)) {
      const tenant = await this.tenants.resolveByHost(host);
      if (!tenant) continue;
      const role = tenant.roleFor(host);
      if (role === TenantHostRole.ADMIN) return tenant;
      // The customers' console belongs to the site's customers, never to the site itself.
      if (role === TenantHostRole.CUSTOMER_CONSOLE) return null;
      if (tenant.consolePath && RequestSurfaceUtils.isAdminRequestContext(req)) return tenant;
    }
    return null;
  }

  /**
   * The site whose address a PLUGIN'S OWN PAGE is open on (`shop.example.com/api/plugins/<slug>/app`), or
   * null. Such a page belongs to the site in its address and has no site switcher, yet its calls carry
   * the console's session: switching the console to another site in the next tab stopped a till in the
   * middle of a sale. The page names itself in the Referer, and only a page on the host it calls counts.
   */
  async pluginPageSite(req: any): Promise<TenantRecord | null> {
    const page = RequestSurfaceUtils.readRefererUrl(req);
    const host = RequestTenantService.hostFrom(req);
    if (!page || !host || page.hostname.toLowerCase() !== host) return null;
    if (!page.pathname.startsWith(`${ApiPathUtils.versioned(SystemConstants.API_PATH.PLUGINS.BASE)}/`)) return null;
    const tenant = await this.tenants.resolveByHost(host);
    return tenant?.roleFor(host) === TenantHostRole.STOREFRONT ? tenant : null;
  }

  /**
   * The SITE whose customers' console this host is, or null. Unlike a workspace host it does not name
   * the tenant: the session does, among the workspaces this site sold the person.
   */
  async customerConsoleSite(req: any): Promise<TenantRecord | null> {
    for (const host of RequestTenantService.hostCandidates(req)) {
      const tenant = await this.tenants.resolveByHost(host);
      if (!tenant) continue;
      return tenant.roleFor(host) === TenantHostRole.CUSTOMER_CONSOLE ? tenant : null;
    }
    return null;
  }

  /**
   * Where a site's customers' console sends a person to sign in: the selling site's own sign-in. The
   * console's people are that site's customers, so they sign in there, once, and the site opens the console
   * for them (WorkspaceConsoleHandoff). Two sign-in pages for the same accounts, with different ways in, was
   * the defect this replaces. '' when the site has no address to send them to: the console's own form stays.
   */
  static async signInOf(siteId: string): Promise<string> {
    const site = await SiteBaseUrl.forSite(siteId, ApplicationUrlUtils.FRONTEND_APP);
    if (!site) return '';
    const next = ApiPathUtils.versioned(SystemConstants.API_PATH.AUTH.WORKSPACE_CONSOLE_OPEN);
    return `${ApplicationUrlUtils.joinApiPath(site, RouteConstants.SEGMENTS.LOGIN)}?next=${encodeURIComponent(next)}`;
  }

  /** What the resolver published on the request, for controllers that must answer differently on a workspace host. */
  static of(req: any): TenantRecord | null {
    const tenant = req?.workspaceTenant;
    return tenant && typeof tenant === 'object' && typeof tenant.id === 'string' ? (tenant as TenantRecord) : null;
  }

  /**
   * What a customers' console may open for one person: the workspaces its sites sold them (their own, and
   * the ones they were invited into).
   * Null anywhere but on a customers' console, where nothing is narrowed.
   */
  static async soldOnCustomerConsole(req: any, db: unknown, userId: string): Promise<string[] | null> {
    const site = WorkspaceHostService.customerConsoleOf(req);
    return site ? new WorkspacePlanGrants(db).memberOfSoldBy(await CustomerConsole.sellersOf(TenantResolverService.shared(db), site), userId) : null;
  }

  /**
   * The site whose customer the request is for, on a customers' console: the one that sold the workspace the
   * session is in, and before that the site the console's host belongs to. As the resolver published it.
   */
  static customerConsoleOf(req: any): TenantRecord | null {
    const site = req?.customerConsoleSite;
    return site && typeof site === 'object' && typeof site.id === 'string' ? (site as TenantRecord) : null;
  }
}
