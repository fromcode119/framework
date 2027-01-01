import { AdminScopeHeaderConstants, AdminSiteHeaderConstants, CookieConstants, TenantMembershipService, TenantRecord, TenantResolutionRefusal, TenantResolverService, CustomerConsole } from '@fromcode119/core';
import { AuthManager } from '@fromcode119/auth';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';

/**
 * Which tenant an ADMIN request is acting in.
 *
 * The admin is one host serving many tenants, so the Host header cannot identify the tenant there —
 * that is why every admin call returned `404 unknown_host` before this existed. The storefront is
 * the opposite: its host IS the customer's site, and it keeps resolving by host.
 *
 * The tenant comes from the SIGNED token, not from anything the client can set. A header or query
 * parameter would let anyone with a session read any tenant by editing a string; the token's
 * `tenantId` claim is minted by us after checking membership and cannot be forged.
 *
 * The claim alone is not enough, though — it would keep working until the token expired after a
 * membership was revoked. So membership is re-checked on every request, and a revoked one is
 * refused immediately rather than at expiry.
 */
export class AdminTenantResolver {
  constructor(
    private readonly auth: AuthManager,
    private readonly tenants: TenantResolverService,
    private readonly memberships: TenantMembershipService,
    private readonly workspaceHosts: WorkspaceHostService,
    /** The workspaces these sites sold that an account is a member of — what their customers' console may open. */
    private readonly soldWorkspaces: (siteIds: string[], userId: string) => Promise<string[]> = async () => [],
    /** The site that sold a workspace. */
    private readonly sellerOf: (workspaceId: string) => Promise<string> = async () => '',
  ) {}

  /**
   * Returns the tenant, or a reason it could not be resolved. `null` reasons are distinct on
   * purpose: "you have not chosen a tenant yet" is a prompt, not a 404, and the client must be able
   * to tell them apart.
   */
  async resolve(req: any): Promise<{ tenant: TenantRecord | null; reason?: TenantResolutionRefusal }> {
    // A WORKSPACE host names its tenant (T6): published on the request even for the login page,
    // which needs to know whose console it is before anyone is signed in.
    const workspace = await this.workspaceHosts.resolve(req);
    req.workspaceTenant = workspace;
    // A site's customers' console: published for the login page too, which wears the site's look.
    const customerConsole = workspace ? null : await this.workspaceHosts.customerConsoleSite(req);
    req.customerConsoleSite = customerConsole;

    const claim = await this.newestValidClaim(AdminTenantResolver.tokensFrom(req));
    if (!claim) return { tenant: null, reason: TenantResolutionRefusal.UNAUTHENTICATED };

    const userId = String(claim?.id || '').trim();
    if (workspace) {
      // The host decides; the session's claim cannot move this request to another tenant. Membership
      // is still checked on every request, exactly as for the shared host.
      if (!(await this.memberships.hasAccess(userId, workspace.id))) {
        return { tenant: null, reason: TenantResolutionRefusal.TENANT_ACCESS_REVOKED };
      }
      return { tenant: workspace };
    }

    // One of the platform's own pages, open over the site: no site is bound to it, and the session's own
    // is remembered so the console can still say which site it is standing on. The header is only a wish:
    // it is granted to whoever runs the platform, and anyone else stays in the site of their session.
    if (!customerConsole && AdminTenantResolver.isPlatformPage(req) && await this.memberships.isPlatformAdminAccount(userId)) {
      const behind = String(claim?.tenantId || '').trim();
      req.siteBehindPlatformPage = behind && await this.memberships.hasAccess(userId, behind) ? behind : '';
      return { tenant: null, reason: TenantResolutionRefusal.NO_TENANT_SELECTED };
    }

    // A plugin's own page acts on the site it is open on, and a console page downloads from the site it was
    // opened for, for a member of that site; anyone else keeps what their session says.
    const pageSite = customerConsole ? null : await this.workspaceHosts.pluginPageSite(req) ?? await this.downloadSite(req);
    const tenantId = String(claim?.tenantId || '').trim();
    if (pageSite && await this.memberships.hasAccess(userId, pageSite.id)) {
      // The session may name another site; the auth gate accepts it for this account only (AuthRequestGate).
      if (tenantId !== pageSite.id) req.pluginPageSession = { userId, tenantId };
      return { tenant: pageSite };
    }

    if (customerConsole) {
      // Only the workspaces its sites sold the person, whatever else the account may administer: the
      // address belongs to the site's customers, and another site's data never opens on it.
      const sold = await this.soldWorkspaces(await CustomerConsole.sellersOf(this.tenants, customerConsole), userId);
      if (!sold.length) return { tenant: null, reason: TenantResolutionRefusal.TENANT_ACCESS_REVOKED };
      if (!tenantId || !sold.includes(tenantId)) return { tenant: null, reason: TenantResolutionRefusal.NO_TENANT_SELECTED };
      // One console may serve several sites: from here on the request is about the one that sold this workspace.
      req.customerConsoleSite = await this.sellerIn(tenantId, customerConsole);
    }
    if (!tenantId) return { tenant: null, reason: TenantResolutionRefusal.NO_TENANT_SELECTED };

    if (!(await this.memberships.hasAccess(userId, tenantId))) {
      return { tenant: null, reason: TenantResolutionRefusal.TENANT_ACCESS_REVOKED };
    }

    const tenant = await this.tenants.resolveById(tenantId);
    if (!tenant) return { tenant: null, reason: TenantResolutionRefusal.UNKNOWN_TENANT };
    // Suspended or archived since this session entered it: like a deleted one, it is no site to stand in. Binding it
    // refused every page, the list of sites included, which is the only place it can be made active again. The
    // customers' console still opens an archived one: its owner takes a plan again there.
    if (!tenant.isActive && !(customerConsole && tenant.isArchived)) return { tenant: null, reason: TenantResolutionRefusal.NO_TENANT_SELECTED };
    return { tenant };
  }

  /**
   * The site a console page was opened for, when the page is downloading a file, or null.
   *
   * The session's site is shared by every tab. A library opened on one site and left open while another tab
   * switched site answered "Media not found" for each of its own files. Only a download names its site on a
   * read, and only a member of that site gets it (`resolve`), so the name opens nothing new.
   */
  private async downloadSite(req: any): Promise<TenantRecord | null> {
    if (String(req?.method || '').toUpperCase() !== 'GET') return null;
    const siteId = String(req?.headers?.[AdminSiteHeaderConstants.NAME.toLowerCase()] ?? '').trim();
    if (!siteId || siteId === AdminSiteHeaderConstants.PLATFORM) return null;
    return (await this.tenants.resolveById(siteId)) ?? null;
  }

  /** Whether the request was made by one of the platform's pages ({@link AdminScopeHeaderConstants}). */
  static isPlatformPage(req: any): boolean {
    return String(req?.headers?.[AdminScopeHeaderConstants.NAME.toLowerCase()] ?? '').trim() === AdminScopeHeaderConstants.PLATFORM;
  }

  /**
   * On a customers' console host, the workspace a console session there is signed in to, when a site of that
   * console sold it to the person ('' otherwise), and that site: the account is kept there.
   *
   * The account the person keeps with the selling site (subscription, support, profile…) is shown in
   * that console. Its requests are the SITE's storefront requests, authenticated by this session: the
   * site is never named by the client (it sold the workspace, on a console the operator declared on
   * the host the browser addressed), and the session must be one this console
   * itself would accept — the same proof, re-checked on every request.
   */
  async customerConsoleAccount(req: any, site: TenantRecord): Promise<{ workspace: string; site: TenantRecord }> {
    const none = { workspace: '', site };
    if ((await this.workspaceHosts.customerConsoleSite(req))?.id !== site.id) return none;
    const claim = await this.newestValidClaim(AdminTenantResolver.tokensFrom(req));
    const userId = String(claim?.id || '').trim();
    const tenantId = String(claim?.tenantId || '').trim();
    if (!userId || !tenantId) return none;
    const sold = await this.soldWorkspaces(await CustomerConsole.sellersOf(this.tenants, site), userId);
    return sold.includes(tenantId) ? { workspace: tenantId, site: await this.sellerIn(tenantId, site) } : none;
  }

  /** The site that sold this workspace; `site` itself when it cannot be read. */
  private async sellerIn(workspaceId: string, site: TenantRecord): Promise<TenantRecord> {
    const seller = await this.sellerOf(workspaceId);
    return !seller || seller === site.id ? site : (await this.tenants.resolveById(seller)) ?? site;
  }

  /**
   * The SESSION COOKIE only — never the Authorization header.
   *
   * AuthManager deliberately ignores Bearer tokens in admin context (a frontend user token arriving
   * alongside the admin client header caused 403s). Reading Bearer here would let a token pick the
   * tenant that the auth layer then refuses to authenticate — two sources of truth disagreeing about
   * the same request. This uses the one the auth layer will actually accept.
   */
  /**
   * The NEWEST session the browser presented, not the first one it happened to send.
   *
   * A browser can hold two cookies of the same name at once — one host-scoped, one written to the
   * apex before admin sessions were narrowed to the host — and it sends BOTH. RFC 6265 orders them by
   * path length and then by AGE, so the STALE one arrives first, and reading "the first" read the
   * dead session on every request.
   *
   * That is what made switching site look like it silently did nothing: the switch really did mint a
   * token carrying the new tenant and really did write the session row, but the next request went on
   * presenting the old cookie, whose claim has no tenant. Nothing errored, because a stale token is
   * perfectly valid — it simply belongs to nobody's site. `clearCookieVariants` exists to delete the
   * apex copy, and `CSRFMiddleware` already reads every value for exactly this reason; the session
   * READ was the one path still assuming there is only ever one.
   *
   * `iat` decides, because the question "which of these sessions is the live one" has a factual
   * answer: the one minted most recently is the one the operator just established.
   */
  private async newestValidClaim(tokens: string[]): Promise<any | null> {
    let newest: any = null;
    for (const token of tokens) {
      try {
        const claim: any = await this.auth.verifyToken(token);
        if (!claim) continue;
        if (!newest || Number(claim.iat ?? 0) >= Number(newest.iat ?? 0)) newest = claim;
      } catch {
        // An expired or forged cookie sitting beside a good one must not deny the good one.
      }
    }
    return newest;
  }

  /** EVERY session cookie on the request, freshest-first order decided by the caller. */
  private static tokensFrom(req: any): string[] {
    const names: string[] = [CookieConstants.AUTH_TOKEN, CookieConstants.CLIENT_AUTH_TOKEN];
    const found: string[] = [];

    // The raw header FIRST, because it is the only place a duplicate survives: cookie-parser keeps
    // one value per name, so `req.cookies` cannot even represent the case this method exists for.
    const raw = String(req?.headers?.cookie || '');
    for (const part of raw.split(';')) {
      const [name, ...rest] = part.trim().split('=');
      if (!names.includes(name)) continue;
      const value = rest.join('=').trim();
      if (value && !found.includes(value)) found.push(value);
    }

    // The tenant middleware runs before cookie-parser on some paths and after it on others.
    const cookies = req?.cookies ?? {};
    for (const name of names) {
      const value = String((cookies as Record<string, unknown>)[name] || '').trim();
      if (value && !found.includes(value)) found.push(value);
    }
    return found;
  }
}
