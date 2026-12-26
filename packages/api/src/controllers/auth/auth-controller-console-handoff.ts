import { Request, Response } from 'express';
import { AccountDirectory, AccountRouteUtils, ApiPathUtils, CoercionUtils, CookieConstants, NetworkAddressUtils, RequestContextUtils, SystemConstants, TenantResolverService, TenantRouteMap, WorkspaceConsoleHandoff, WorkspacePlanGrants, CustomerConsole } from '@fromcode119/core';
import { ApiConfig } from '@api/config/api-config';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';
import { AuthControllerSignInLink } from '@api/controllers/auth/auth-controller-sign-in-link';
import { WorkspaceAccessDeniedError } from '@api/services/request/workspace-access-denied-error';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';
import { PendingSignupWorkspace } from '@api/services/tenants/pending-signup-workspace';
import { SelfServeWorkspaceService } from '@api/services/tenants/self-serve-workspace-service';

/**
 * One sign-in on the site that sold you a workspace, and you are in that workspace's console.
 *
 * `POST /auth/workspace-console` (signed in, on the selling site) answers the address to open: the
 * workspace's own host with a one-minute, single-use key, or `''` when this site sold this account no
 * workspace; and `console`, the site's customers' console, when it has one.
 * `GET /auth/workspace-console/enter?token=…` (on the workspace's host) spends the key, signs
 * the account in there and opens the console. Every refusal lands on that host's sign-in page, so the
 * worst case is the second sign-in the person used to need anyway.
 *
 * The entry is console traffic (`PlatformHandoffReturnUtils`), so the session it mints is the console's
 * host-scoped one, not the site visitor's.
 */
export class AuthControllerConsoleHandoff extends AuthControllerSignInLink {
  /** The console's own sign-in keeps the readable user cookie as long as the session: seven days. */
  private static readonly USER_COOKIE_SECONDS = 7 * 24 * 60 * 60;
  /** A section of the account, as the site's account page names it in its address. */
  private static readonly SECTION = /^[a-z0-9-]{1,64}$/;

  async workspaceConsole(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    // Only a person signed in in the browser: an API key must not turn into a console session.
    if ((req as any).user?.isApiKey) return res.status(403).json({ error: 'Forbidden' });
    return res.json(await this.consoleAnswer(req));
  }

  /**
   * `GET /auth/workspace-console`: whether the signed-in person's account is on this site, `{ stays }`, so the server
   * can draw its page. Only asks: no key is made and no workspace. `false` whenever the post above could answer
   * anything but "nowhere else", a workspace the site still owes included, which that call settles.
   */
  async accountStays(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const site = CoercionUtils.toString(RequestContextUtils.getTenantId()).trim();
    const userId = CoercionUtils.toString((req as any).user?.id).trim();
    if (!site || !userId || (req as any).user?.isApiKey) return res.json({ stays: !site });
    const tenants = TenantResolverService.shared(this.db);
    if (await CustomerConsole.hostOf(tenants, await tenants.resolveById(site))) return res.json({ stays: false });
    const [offer, elsewhere] = await Promise.all([this.pendingWorkspaces?.offerFor(site), this.worksElsewhere(site, userId)]);
    if (offer?.enabled) return res.json({ stays: false });
    // Most people belong to this site alone, and then there is no sold workspace to look for.
    if (!elsewhere) return res.json({ stays: true });
    const person = await this.consoleAccountOf(userId);
    // A workspace they bought is one they are a member of, so the memberships are read once.
    const [member, held] = await Promise.all([
      new WorkspacePlanGrants(this.db).memberOfSoldBy(site, person), person === userId ? this.heldByConsoleAccount(site, userId) : false,
    ]);
    return res.json({ stays: !member.length && !held });
  }

  /**
   * `GET /auth/workspace-console/open`: the same answer, followed as a navigation. A link on the selling site
   * lands straight in the console, with no account page painted on the way and no page left in the history
   * that would send Back forward again. Whatever the account page still decides (a guest, an address to
   * prove, an account with no console) is sent to that page.
   */
  async openWorkspaceConsole(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const account = AccountRouteUtils.base();
    if ((req as any).user?.isApiKey) return res.redirect(302, account);
    const answer = await this.consoleAnswer(req);
    return res.redirect(302, (!answer.prove && (answer.url || answer.console)) || account);
  }

  /** Where the signed-in person's console is: a one-time entry into their workspace, the console's address, or neither. */
  private async consoleAnswer(req: Request): Promise<{ url: string; console: string; prove?: boolean }> {
    const site = CoercionUtils.toString(RequestContextUtils.getTenantId()).trim();
    const userId = CoercionUtils.toString((req as any).user?.id).trim();
    if (!site || !userId) return { url: '', console: '' };
    // A site with a customers' console keeps its whole account there: `console` is that address, so the
    // site's own account pages can send everyone to it, with a workspace to open or without.
    const { consoleHost, sellers } = await this.db.withPlatformAdmin(async () => {
      const tenants = new TenantResolverService(this.db);
      const seller = await tenants.resolveById(site);
      return { consoleHost: (await CustomerConsole.hostOf(tenants, seller)).trim().toLowerCase(), sellers: seller ? await CustomerConsole.sellersOf(tenants, seller) : [site] };
    });
    const consoleAddress = consoleHost ? SelfServeWorkspaceService.address(consoleHost, this.getRequestHostAndProto(req)) : '';
    // The workspace belongs to the PERSON: a site account whose address also has a console account owns
    // it through that console account (the one that holds roles), so that is whom the console opens for.
    const person = await this.consoleAccountOf(userId);
    const grants = new WorkspacePlanGrants(this.db);
    // Their own workspace first; else one its buyer invited them into, which is theirs to open as well.
    const [own, open] = await Promise.all([grants.soldTo(site, person), grants.memberOfSoldBy(site, person)]);
    let workspaceId = own.find((id) => open.includes(id)) ?? open[0];
    // Then one another site of the same console sold them: they only signed in on the wrong one.
    if (!workspaceId) [workspaceId] = await grants.memberOfSoldBy(sellers, person);
    if (!workspaceId && (await this.settleOwedWorkspace(req, site, userId))) {
      [workspaceId] = await grants.soldTo(site, person);
    }
    // The person's workspace is held by the console account with this address, which this sign-in may not
    // open until the address is proved: the site asks for its sign-in again (a provider or the emailed
    // link proves it) instead of leaving the person at a console sign-in they have no password for.
    if (!workspaceId) return { url: '', console: consoleAddress, prove: person === userId && (await this.heldByConsoleAccount(site, userId)) };
    // The site's customers' console when it has one (one address for all its customers), else the
    // workspace's own host.
    const workspace = await this.db.withPlatformAdmin(() => new TenantResolverService(this.db).resolveById(workspaceId));
    const host = consoleHost || CoercionUtils.toString(workspace?.primaryHost).trim().toLowerCase();
    if (!host) return { url: '', console: consoleAddress };
    const token = await new WorkspaceConsoleHandoff(this.db).issue(person, workspaceId, site, Date.now(), CoercionUtils.toString((req as any).user?.jti));
    const enter = ApiPathUtils.versioned(SystemConstants.API_PATH.AUTH.WORKSPACE_CONSOLE_ENTER).replace(/^\/+/, '');
    return { url: `${SelfServeWorkspaceService.address(host, this.getRequestHostAndProto(req))}${enter}?token=${encodeURIComponent(token)}`, console: consoleAddress };
  }

  /**
   * The account the console opens for the person signed in with this site account: the console account
   * with the same address, which holds the person's roles — but only once the person proved that address
   * themselves (emailed link or a sign-in provider). An address merely typed in, or confirmed by a site's
   * operator, never opens another account.
   */
  private async consoleAccountOf(userId: string): Promise<string> {
    const user: any = await this.db.withPlatformAdmin(() => this.db.findOne(SystemConstants.TABLE.USERS, { id: Number(userId) }));
    return user && (await this.isEmailProven(user.id, user.email)) ? AccountDirectory.roleHolderOf(this.db, userId) : userId;
  }

  /** Whether this account, or the console account with its address, is a member of anything but this site. */
  private worksElsewhere(site: string, userId: string): Promise<boolean> {
    return this.db.withPlatformAdmin(async () => {
      const holder = await AccountDirectory.roleHolderOf(this.db, userId);
      return new WorkspacePlanGrants(this.db).worksElsewhere(site, [...new Set([userId, holder])]);
    });
  }

  /** Whether the console account with this account's address holds a workspace this site sold. */
  private async heldByConsoleAccount(site: string, userId: string): Promise<boolean> {
    const holder = await AccountDirectory.roleHolderOf(this.db, userId);
    return holder !== userId && (await new WorkspacePlanGrants(this.db).soldTo(site, holder)).length > 0;
  }

  protected override openOwedWorkspace(req: Request, site: string, userId: string): Promise<boolean> {
    return this.settleOwedWorkspace(req, site, userId);
  }

  /**
   * An account the site has no workspace for yet — one made before the site sold workspaces, one whose
   * creation failed, or the site's own staff signing in like anyone else — gets the workspace sign-up
   * would have given it. Created the same way sign-up creates it, once, with a proved email.
   */
  private async settleOwedWorkspace(req: Request, site: string, userId: string): Promise<boolean> {
    const owed = this.pendingWorkspaces;
    if (!owed || !(await owed.offerFor(site)).enabled) return false;
    const user: any = await this.db.findOne(SystemConstants.TABLE.USERS, { id: Number(userId) });
    if (!user) return false;
    // Same standard as a sign-in: an account with an unproved address is refused; a legacy one with no
    // record of it is treated as proved, exactly as `login` treats it.
    if (await this.requiresEmailVerification(user.id)) return false;
    if (await this.isAnonymousAccount(user.id) || !this.isValidEmail(this.normalizeEmail(user.email))) return false;
    // Once per account and site: a workspace that was sold and later left is not sold again.
    const owners = await new WorkspacePlanGrants(this.db).owners(site);
    if (owners.includes(userId) || owners.includes(await AccountDirectory.roleHolderOf(this.db, userId))) return false;
    const name = [user.firstName, user.lastName].map((part) => CoercionUtils.toString(part).trim()).filter(Boolean).join(' ') || CoercionUtils.toString(user.email).split('@')[0];
    // A row already owed (or being created by another request) is settled, never overwritten.
    if (!(await PendingSignupWorkspace.metaStore(this.db).get(PendingSignupWorkspace.key(userId)))) await owed.remember(userId, site, name);
    return Boolean(await owed.settle(userId, CoercionUtils.toString(user.email), this.getRequestHostAndProto(req)));
  }

  async enterConsole(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const login = ApiConfig.getInstance().appRoutes.auth.LOGIN;
    const token = CoercionUtils.toString(req.query?.token);
    // This navigation finds its tenant by the host and never passes the console's resolver, so the
    // customers' console is looked up here and published for the sign-in below, which narrows by it.
    const customerConsole = await this.db.withPlatformAdmin(() => new WorkspaceHostService(new TenantResolverService(this.db)).customerConsoleSite(req));
    (req as any).customerConsoleSite = customerConsole;
    const handoff = new WorkspaceConsoleHandoff(this.db);
    const sellers = customerConsole ? await this.db.withPlatformAdmin(() => CustomerConsole.sellersOf(new TenantResolverService(this.db), customerConsole)) : [];
    // On the customers' console the key says which workspace to open; on a workspace host the host does.
    const key = customerConsole
      ? await handoff.spendOnCustomerConsole(token, sellers)
      : await handoff.spend(token, CoercionUtils.toString(RequestContextUtils.getTenantId()).trim());
    if (!key) return res.redirect(302, login);
    const workspaceId = customerConsole && 'tenantId' in key ? String(key.tenantId) : '';
    // Only the selling site's own page may open it: a key pasted into a link elsewhere would otherwise sign
    // whoever followed it in to somebody else's console. Our pages send their origin as the Referer.
    if (!(await this.cameFromSite(req, key.sellerSiteId))) return res.redirect(302, login);

    // The key names the account itself, and that may be the person's console account, which this site's
    // view of accounts does not show.
    const user = await this.db.withPlatformAdmin(() => this.db.findOne(SystemConstants.TABLE.USERS, { id: Number(key.userId) }));
    if (!user || (await this.getUserAccountStatus(user.id)) !== AccountStatus.ACTIVE) return res.redirect(302, login);
    // The same gates as a password sign-in: the key stands in for none of them, so such an account
    // signs in here and is taken through the step it owes (second factor, new password, confirmed email).
    if (await this.isTwoFactorEnabled(user.id)) return res.redirect(302, login);
    if (await this.getForcePasswordReset(user.id)) return res.redirect(302, login);
    if (await this.requiresEmailVerification(user.id)) return res.redirect(302, login);
    let loginResult;
    try {
      loginResult = await this.issueLoginSession(req, res, user, '', workspaceId, key.openedBy);
    } catch (error) {
      if (error instanceof WorkspaceAccessDeniedError) return res.redirect(302, login);
      throw error;
    }
    await this.manager.writeLog('INFO', `Workspace console opened from the selling site by ${this.normalizeEmail(user.email)}`, 'system', { event: 'auth.login.workspace', email: this.normalizeEmail(user.email),
      userId: user.id, ip: NetworkAddressUtils.resolveClientIp(req),
    }).catch(() => {});

    // The console paints its signed-in state from its readable user cookie, which its own sign-in form
    // writes (host-scoped, beside the httpOnly session); it then re-reads the account from the server.
    const summary = { id: loginResult.user?.id, email: loginResult.user?.email, firstName: loginResult.user?.firstName, lastName: loginResult.user?.lastName, roles: loginResult.user?.roles };
    res.cookie(CookieConstants.AUTH_USER, JSON.stringify(summary), {
      ...this.getCookieOptions(req, false, AuthControllerConsoleHandoff.USER_COOKIE_SECONDS * 1000),
      httpOnly: false,
      domain: undefined,
    });
    // A customers' console also holds the person's account with its site: a link to one of its sections lands there.
    const section = CoercionUtils.toString(req.query?.section).trim().toLowerCase();
    return res.redirect(302, customerConsole && AuthControllerConsoleHandoff.SECTION.test(section) ? AccountRouteUtils.sectionPath(section) : '/');
  }

  /**
   * Whether the navigation's Referer is one of the issuing site's own addresses. A site shown under a path of
   * another site's host counts there only while it is shown, and only under its path when the browser names one.
   */
  private async cameFromSite(req: Request, siteId: string): Promise<boolean> {
    let page: URL;
    try { page = new URL(CoercionUtils.toString(req.get('referer'))); } catch { return false; }
    if (!page.hostname || !siteId) return false;
    const tenants = new TenantResolverService(this.db);
    const site = await this.db.withPlatformAdmin(() => tenants.resolveById(siteId));
    if (!site) return false;
    const isPage = (host: unknown): boolean => CoercionUtils.toString(host).trim().toLowerCase().split(':')[0] === page.hostname.toLowerCase();
    if ([site.primaryHost, ...(site.hostAliases ?? [])].some(isPage)) return true;
    const shown = site.publicAddress;
    if (!shown || !isPage(shown.host) || (page.pathname !== '/' && shown.inner(page.pathname) === null)) return false;
    return TenantRouteMap.mayShow(site, await this.db.withPlatformAdmin(() => tenants.list()));
  }
}
