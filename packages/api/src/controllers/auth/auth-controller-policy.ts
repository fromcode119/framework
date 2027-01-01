import { InspectorAccess, StorefrontVisitorUser } from '@fromcode119/auth';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';
import { WorkspaceAccessDeniedError } from '@api/services/request/workspace-access-denied-error';
import { Request, Response } from 'express';
import { AccountScope, NetworkAddressUtils, PlatformSettingsService, SystemConstants, TenantMembershipService, TenantMode, CookieConstants, WorkspacePlanGrants, CustomerConsole, TenantResolverService } from '@fromcode119/core';
import { randomUUID } from 'crypto';
import { AuthControllerTenantSelection } from '@api/controllers/auth/auth-controller-tenant-selection';
import { LoginTenantChoice } from '@api/controllers/auth/login-tenant-choice';

/**
 * Issuing the session a successful login gets.
 *
 * The last link in the auth chain before the flows that use it. The policy it enforces arrives
 * from the links below — settings, throttle, account state, tenant selection — each split out when
 * this file reached 567 lines, following the chain this controller was already built as.
 */
export class AuthControllerPolicy extends AuthControllerTenantSelection {
  /** The surface the request binder records for a request that reached a site by its own host. */
  private static readonly STOREFRONT_SURFACE = 'storefront';

  /**
   * Makes an account that signs up on a site's STOREFRONT a customer of that site.
   *
   * `users` is global; what makes an account one of a site's customers is its membership, and a login
   * enters the storefront's site only for a member (LoginTenantChoice). Sign-up created the account and
   * nothing else, so a customer who registered on a storefront was issued a session tied to no site,
   * which the storefront refused on the next request. Same rule as a plugin creating a person
   * (`context.users.create`), made stricter: ANY existing membership row is left alone, whatever its
   * state — a site's administrator keeps their roles, and a customer the site suspended cannot
   * re-activate themselves by signing up again or signing in with a provider.
   */
  protected async joinStorefrontSite(req: Request, userId: string | number): Promise<void> {
    if (await this.belongsToStorefrontSite(req, userId)) return;
    await new TenantMembershipService(this.db).grant(String(userId), AuthControllerPolicy.storefrontSiteId(req), ['customer']);
  }

  /**
   * Whether the account already belongs to the storefront's site — any membership, in any state — or
   * there is no storefront site to join (the console, the platform host, a single-site deployment).
   * An account that does NOT belong would be JOINING the site, which is signing up: it is allowed only
   * where the site's registration is open.
   */
  protected async belongsToStorefrontSite(req: Request, userId: string | number): Promise<boolean> {
    const storefrontId = AuthControllerPolicy.storefrontSiteId(req);
    if (!TenantMode.isEnabled() || !storefrontId) return true;
    if (await new TenantMembershipService(this.db).hasAccess(String(userId), storefrontId)) return true;
    return Boolean(await this.db.findOne(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { user_id: String(userId), tenant_id: storefrontId }));
  }

  /**
   * On a site's storefront, the console account of someone on the team of a workspace that site sold, or
   * null. The storefront finds only its own people, and such a person is not one of them (they hold no
   * membership on the site, so their account stays the workspace's), yet this is where they sign in.
   */
  protected async soldWorkspaceTeamAccount(req: Request, email: string): Promise<any> {
    const siteId = AuthControllerPolicy.storefrontSiteId(req);
    if (!TenantMode.isEnabled() || !siteId || !email) return null;
    const account = await this.db.withPlatformAdmin(() => this.db.findOne(SystemConstants.TABLE.USERS, { email, account_scope: AccountScope.CONSOLE }));
    return account && await this.onlyOnTeamOfSoldWorkspace(siteId, String(account.id)) ? account : null;
  }

  /**
   * On the team of a workspace sold by this site, or by another site whose customers use the same console, and
   * holding no membership row on this site in any state. A row of any state keeps the site's own rules: one the
   * site suspended stays shut out.
   */
  protected async onlyOnTeamOfSoldWorkspace(siteId: string, userId: string): Promise<boolean> {
    const row = await this.db.withPlatformAdmin(() => this.db.findOne(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { user_id: userId, tenant_id: siteId }));
    if (row) return false;
    const tenants = TenantResolverService.shared(this.db);
    const site = await tenants.resolveById(siteId);
    const sellers = site ? await CustomerConsole.sellersOf(tenants, site) : [siteId];
    return (await new WorkspacePlanGrants(this.db).memberOfSoldBy(sellers, userId)).length > 0;
  }

  protected static storefrontSiteId(req: Request): string {
    return (req as any).tenantSurface === AuthControllerPolicy.STOREFRONT_SURFACE ? String((req as any).tenant?.id ?? '') : '';
  }

  protected async issueLoginSession(req: Request, res: Response, user: any, circleSessionId = '', preferredTenantId = '', openedBy = '') {
    // A circle's account is the same account on each of its sites: its first sign-in on one makes it a customer there.
    if (AccountScope.isCircle(user.account_scope)) {
      await this.joinStorefrontSite(req, user.id);
      // Signing in on a site oneself, after having left it, joins it again.
      const siteId = AuthControllerPolicy.storefrontSiteId(req);
      if (!circleSessionId && siteId) await this.deleteMeta(AccountScope.leftSiteKey(user.id, siteId));
    }
    // Bake EFFECTIVE roles (legacy column ∪ `_system_users_roles` junction) into the session token so
    // role assignments from the admin Roles UI / plugins actually drive guards and runtime behavior.
    const roles = await this.resolveEffectiveRoles(user);
    // Bake effective PERMISSIONS too so the admin client can decide console entry + permission-scoped
    // nav without an extra round-trip. Admins get ['*']; scoped operators get their set.
    const permissions = await this.auth.getUserPermissions(Number(user.id)).catch(() => [] as string[]);
    const jti = randomUUID();
    // Both flags ride on the user so the admin knows, before any page renders, whether this account
    // may act on the PLATFORM (install code, delete a plugin, switch the theme) or only on its site.
    // On a single-tenant deployment every ADMIN is the platform, exactly as before tenancy existed — an
    // admin, not every account: a customer marked so was let through the console's door.
    const multiTenant = TenantMode.isEnabled();
    const memberships = new TenantMembershipService(this.db);
    const singleSiteAdmin = roles.includes('admin');
    const platformAdmin = multiTenant ? await memberships.isPlatformAdminAccount(String(user.id)) : singleSiteAdmin;
    // Whether this account administers ANY site — what the admin's own door checks. Without it a site
    // administrator whose global role is `customer` is turned away before it can pick a site.
    const siteAdmin = multiTenant ? await memberships.administersAnyTenant(String(user.id)) : singleSiteAdmin;
    const userResponse = {
      id: String(user.id),
      email: this.normalizeEmail(user.email),
      firstName: this.readUserFirstName(user),
      lastName: this.readUserLastName(user),
      roles,
      permissions,
      jti,
      platformAdmin,
      siteAdmin,
      multiTenant,
      // An account an app started without one: the app offers to add an email or a provider to it.
      anonymous: await this.isAnonymousAccount(Number(user.id)),
    };
    // Said by the token itself, so only a sign-in an app made can be renewed (AuthControllerAppSession).
    const appSession = this.isAppRequest(req);
    const sessionDurationMinutes = await (appSession ? this.getAppSessionDurationMinutes() : this.getSessionDurationMinutes());
    const maxAgeMs = sessionDurationMinutes * 60 * 1000;
    // Which tenants may this account enter, and which is it entering now?
    //
    // Login itself is TENANT-LESS: the account is global, so credentials are checked before any
    // tenant is known. Only afterwards does membership decide where they may go. The console opens
    // on the site its address names, else the one worked in last (ConsoleSiteChoice). Single-tenant deployments skip all of this and behave exactly as before.
    const availableTenants = await this.resolveAvailableTenants(String(user.id), req);
    // On a WORKSPACE host the host names the tenant (T6): the session enters it, and an account
    // that is not a member of it is refused here rather than signed in with nowhere to go.
    const workspace = WorkspaceHostService.of(req);
    if (workspace && !availableTenants.some((tenant) => tenant.id === workspace.id)) {
      throw new WorkspaceAccessDeniedError(workspace.slug);
    }
    // On a CUSTOMERS' console the session enters one of the workspaces its sites sold this
    // person — the one the sign-in came for, else the first. Anyone it sold nothing is refused.
    const customerConsole = workspace ? null : WorkspaceHostService.customerConsoleOf(req);
    let soldWorkspaceId: string | undefined;
    if (customerConsole) {
      const sellers = await CustomerConsole.sellersOf(TenantResolverService.shared(this.db), customerConsole);
      let sold = await new WorkspacePlanGrants(this.db).memberOfSoldBy(sellers, String(user.id));
      // One of the site's own people with no workspace yet gets the one its sign-up would have given.
      for (const seller of sold.length ? [] : sellers) {
        if (!(await memberships.hasAccess(String(user.id), seller)) || !(await this.openOwedWorkspace(req, seller, String(user.id)))) continue;
        sold = await new WorkspacePlanGrants(this.db).memberOfSoldBy(sellers, String(user.id));
        break;
      }
      if (!sold.length) throw new WorkspaceAccessDeniedError(customerConsole.slug);
      soldWorkspaceId = sold.includes(preferredTenantId) ? preferredTenantId : sold[0];
    }
    // On a site's STOREFRONT host that site is the one being logged into — see LoginTenantChoice.
    const storefrontId: string | null = (req as any).tenantSurface === AuthControllerPolicy.STOREFRONT_SURFACE
      ? ((req as any).tenant?.id ?? null)
      : null;
    const memberOfStorefront = storefrontId ? await memberships.hasAccess(String(user.id), storefrontId) : false;
    // A person on the team of a workspace this site sold signs in here as its buyer does, so the site can
    // open their console — but holds nothing on the site: no membership is written (the account stays the
    // workspace's own), and the session carries no roles, so global ones never act here.
    const teamOfSoldWorkspace = Boolean(storefrontId) && !memberOfStorefront
      && await this.onlyOnTeamOfSoldWorkspace(String(storefrontId), String(user.id));
    const consoleSignIn = multiTenant && this.isAdminRequestContext(req);
    const selectedTenantId = LoginTenantChoice.choose({
      workspaceId: workspace?.id ?? soldWorkspaceId,
      storefrontId,
      mayEnterStorefront: memberOfStorefront || teamOfSoldWorkspace,
      administeredIds: availableTenants.map((tenant) => tenant.id),
      consoleSiteId: consoleSignIn ? await this.consoleEntrySite(req, await this.visitedConsoleSites(String(user.id)), availableTenants) : undefined,
    });

    if (consoleSignIn && selectedTenantId) await this.rememberConsoleSite(String(user.id), selectedTenantId);

    // Entering a site at login is entering it scoped — same rule as switching site later.
    const scoped = teamOfSoldWorkspace && selectedTenantId === storefrontId
      ? { roles: [] as string[], permissions: [] as string[] }
      : await this.scopeSessionToTenant(String(user.id), selectedTenantId, { roles, permissions });
    userResponse.roles = scoped.roles;
    userResponse.permissions = scoped.permissions;
    const token = await this.auth.generateToken(appSession ? StorefrontVisitorUser.inApp({ ...userResponse, appSession }) : userResponse, {
      expiresIn: `${sessionDurationMinutes}m`,
      tenantId: selectedTenantId,
    });
    const expiresAt = new Date(Date.now() + maxAgeMs);
    const sessionId = randomUUID();

    await this.db.insert(SystemConstants.TABLE.SESSIONS, {
      id: sessionId,
      userId: user.id,
      tenantId: selectedTenantId,
      tokenId: jti,
      circleSessionId: circleSessionId || null,
      openedBy: openedBy || null,
      expiresAt,
      userAgent: req.headers['user-agent'],
      ipAddress: NetworkAddressUtils.resolveClientIp(req)
    });

    const cookieOptions = this.getCookieOptions(req, false, maxAgeMs);
    const sessionCookieName = this.getSessionCookieName(req);

    // Each surface owns ONE cookie name (admin `fc_token`, storefront `userToken`) and the auth
    // middleware only ever reads the one belonging to the caller's surface — so the two sessions cannot
    // contaminate each other and there is nothing "conflicting" to clear. Logging in on the storefront
    // used to delete `fc_token`/`fc_user`, i.e. signing in as a customer silently ended the operator's
    // admin session in the other tab. A login issues its own cookie and touches no other surface.
    this.writeSessionCookie(res, sessionCookieName, token, cookieOptions);
    // A new session on this site has not been offered to the circle yet.
    if (sessionCookieName === CookieConstants.CLIENT_AUTH_TOKEN) this.forgetCircleLink(req, res);

    // The token above carries the real roles; the admin is told what an inspector may SEE.
    return { token, user: InspectorAccess.presentToAdmin(userResponse), availableTenants };
  }

  /** Creates the workspace a site owes this person, where the controller can (AuthControllerConsoleHandoff). */
  protected openOwedWorkspace(_req: Request, _site: string, _userId: string): Promise<boolean> {
    return Promise.resolve(false);
  }
}
