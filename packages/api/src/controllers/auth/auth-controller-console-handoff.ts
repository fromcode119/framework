import { Request, Response } from 'express';
import { ApiPathUtils, CoercionUtils, CookieConstants, NetworkAddressUtils, RequestContextUtils, SystemConstants, TenantResolverService, WorkspaceConsoleHandoff, WorkspacePlanGrants } from '@fromcode119/core';
import { ApiConfig } from '@api/config/api-config';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';
import { AuthControllerSignInLink } from '@api/controllers/auth/auth-controller-sign-in-link';
import { WorkspaceAccessDeniedError } from '@api/services/request/workspace-access-denied-error';
import { SelfServeWorkspaceService } from '@api/services/tenants/self-serve-workspace-service';

/**
 * One sign-in on the site that sold you a workspace, and you are in that workspace's console.
 *
 * `POST /auth/workspace-console` (signed in, on the selling site) answers the address to open: the
 * workspace's own host with a one-minute, single-use key, or `''` when this site sold this account no
 * workspace. `GET /auth/workspace-console/enter?token=…` (on the workspace's host) spends the key, signs
 * the account in there and opens the console. Every refusal lands on that host's sign-in page, so the
 * worst case is the second sign-in the person used to need anyway.
 *
 * The entry is console traffic (`PlatformHandoffReturnUtils`), so the session it mints is the console's
 * host-scoped one, not the site visitor's.
 */
export class AuthControllerConsoleHandoff extends AuthControllerSignInLink {
  /** The console's own sign-in keeps the readable user cookie as long as the session: seven days. */
  private static readonly USER_COOKIE_SECONDS = 7 * 24 * 60 * 60;

  async workspaceConsole(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const site = CoercionUtils.toString(RequestContextUtils.getTenantId()).trim();
    const userId = CoercionUtils.toString((req as any).user?.id).trim();
    if (!site || !userId) return res.json({ url: '' });
    const [workspaceId] = await new WorkspacePlanGrants(this.db).soldTo(site, userId);
    if (!workspaceId) return res.json({ url: '' });
    const workspace = await this.db.withPlatformAdmin(() => new TenantResolverService(this.db).resolveById(workspaceId));
    const host = CoercionUtils.toString(workspace?.primaryHost).trim().toLowerCase();
    if (!host) return res.json({ url: '' });
    const token = await new WorkspaceConsoleHandoff(this.db).issue(userId, workspaceId);
    const enter = ApiPathUtils.versioned(SystemConstants.API_PATH.AUTH.WORKSPACE_CONSOLE_ENTER).replace(/^\/+/, '');
    return res.json({ url: `${SelfServeWorkspaceService.address(host, this.getRequestHostAndProto(req))}${enter}?token=${encodeURIComponent(token)}` });
  }

  async enterConsole(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const login = ApiConfig.getInstance().appRoutes.auth.LOGIN;
    const here = CoercionUtils.toString(RequestContextUtils.getTenantId()).trim();
    const userId = await new WorkspaceConsoleHandoff(this.db).spend(CoercionUtils.toString(req.query?.token), here);
    if (!userId) return res.redirect(302, login);

    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: Number(userId) });
    if (!user || (await this.getUserAccountStatus(user.id)) !== AccountStatus.ACTIVE) return res.redirect(302, login);
    // The key cannot stand in for the second factor: such an account signs in here with its code.
    if (await this.isTwoFactorEnabled(user.id)) return res.redirect(302, login);
    let loginResult;
    try {
      loginResult = await this.issueLoginSession(req, res, user);
    } catch (error) {
      if (error instanceof WorkspaceAccessDeniedError) return res.redirect(302, login);
      throw error;
    }
    await this.manager.writeLog('INFO', `Workspace console opened from the selling site by ${this.normalizeEmail(user.email)}`, 'system', {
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
    return res.redirect(302, '/');
  }
}
