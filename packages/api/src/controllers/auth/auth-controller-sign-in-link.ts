import { Request, Response } from 'express';
import { CoercionUtils, LinkOnlyAccount, NetworkAddressUtils, PluginSignInLink, RequestContextUtils, SystemConstants } from '@fromcode119/core';
import { ApiConfig } from '@api/config/api-config';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';
import { AuthControllerSsoEmail } from '@api/controllers/auth/auth-controller-sso-email';
import { WorkspaceAccessDeniedError } from '@api/services/request/workspace-access-denied-error';

/**
 * `GET /auth/sign-in-link?token=…` — the link a plugin emailed (`context.users.issueSignInLink`).
 *
 * Signs the person in on the site the link was issued for and redirects to the path the plugin named.
 * The link is not spent on use (mail scanners open links first); it stops working when it expires (a link
 * issued with no expiry never does) or a newer one is issued. An expired link still names the page it was for, so it lands there with
 * `signInLinkError=expired` and that page offers a fresh link; the person has no password to use instead.
 * An account whose owner has chosen a password signs in with it: the link then leads to the sign-in page, which
 * goes on to that same page, or straight there when that person is already signed in.
 * Any other refusal lands on the sign-in page with `signInLinkError`, never a JSON page.
 */
export class AuthControllerSignInLink extends AuthControllerSsoEmail {
  async signInWithLink(req: Request, res: Response) {
    const login = ApiConfig.getInstance().appRoutes.auth.LOGIN;
    const token = CoercionUtils.toString(req.query?.token);
    if (!token) return this.refuseLink(res, login, 'invalid');

    const row = await this.readMetaRow(PluginSignInLink.tokenKey(PluginSignInLink.hash(token)));
    let payload: any = null;
    try { payload = row?.value ? JSON.parse(String(row.value)) : null; } catch { payload = null; }
    const userId = Number(payload?.userId || 0);
    if (!userId || !PluginSignInLink.isReadableExpiry(payload?.expiresAt)) return this.refuseLink(res, login, 'invalid');
    // A link issued on one site does not sign anyone in on another.
    const here = String(RequestContextUtils.getTenantId() ?? '').trim() || null;
    if ((payload?.tenantId ?? null) !== here) return this.refuseLink(res, login, 'invalid');

    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: userId });
    if (!user || this.normalizeEmail(user.email) !== this.normalizeEmail(payload?.email)) return this.refuseLink(res, login, 'invalid');
    const next = PluginSignInLink.safeNext(payload?.next);
    // Asked before the expiry: a fresh link would not sign this person in either.
    if (!(await LinkOnlyAccount.is(this.db, user))) {
      const signedIn = this.parseUserId((req as any).user?.id) === Number(user.id);
      return signedIn ? res.redirect(302, next) : this.refuseLink(res, login, 'password', next);
    }
    if (PluginSignInLink.isExpired(payload?.expiresAt)) return this.refuseLink(res, next, 'expired');
    if ((await this.getUserAccountStatus(user.id)) !== AccountStatus.ACTIVE) return this.refuseLink(res, login, 'inactive');
    // A link cannot ask for the second factor; such an account signs in with its password and code.
    if (await this.isTwoFactorEnabled(user.id)) return this.refuseLink(res, login, 'twoFactor');

    // Opening a link sent to the address proves the address.
    await this.setEmailVerified(user.id, true);
    await this.joinStorefrontSite(req, user.id);
    let loginResult;
    try {
      loginResult = await this.issueLoginSession(req, res, user);
    } catch (error) {
      if (error instanceof WorkspaceAccessDeniedError) return this.refuseLink(res, login, 'invalid');
      throw error;
    }
    await this.manager.writeLog('INFO', `Sign-in link used by ${this.normalizeEmail(user.email)}`, 'system', { event: 'auth.login.link', email: this.normalizeEmail(user.email),
      userId: user.id, ip: NetworkAddressUtils.resolveClientIp(req),
    }).catch(() => {});

    this.writePageHandoff(req, res, loginResult);
    return res.redirect(302, next);
  }

  private refuseLink(res: Response, path: string, reason: string, next = '') {
    const url = new URL(path, 'http://local');
    url.searchParams.set('signInLinkError', reason);
    if (next) url.searchParams.set('next', next);
    return res.redirect(302, `${url.pathname}${url.search}`);
  }
}
