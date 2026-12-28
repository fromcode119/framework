import { Request, Response } from 'express';
import { CoercionUtils, CookieConstants, RequestContextUtils, RouteConstants } from '@fromcode119/core';
import { AuthControllerSsoOauth } from '@api/controllers/auth/auth-controller-sso-oauth';
import { AuthErrorCode } from '@api/controllers/auth/enums/auth-error-code.enum';
import { ILoginThrottleSettings } from '@api/controllers/auth/interfaces/login-throttle-settings.interface';
import { SsoAccountLink } from '@api/controllers/auth/sso/sso-account-link';
import { SsoEmailCode } from '@api/controllers/auth/sso/sso-email-code';
import { SsoEmailTicket } from '@api/controllers/auth/sso/sso-email-ticket';
import { SsoIdentity } from '@api/controllers/auth/sso/sso-identity';
import { SsoOauthState } from '@api/controllers/auth/sso/sso-oauth-state';
import { SsoSignInError } from '@api/controllers/auth/sso/enums/sso-sign-in-error.enum';
import { WorkspaceAccessDeniedError } from '@api/services/request/workspace-access-denied-error';

/**
 * A provider that gave no address (Facebook, for a profile it has none to give for): the visitor types one,
 * types back the code sent to it, and is signed in on the same page. The proved address then follows the rule
 * of a provider that vouches for its own: it signs in to the account that has it, or opens one.
 */
export class AuthControllerSsoEmail extends AuthControllerSsoOauth {
  /** `{ email }` sends a code there; `{ code }` signs in and answers with the page to go on to. */
  async ssoEmail(req: Request, res: Response) {
    const parsed = SsoEmailTicket.parse(req.cookies?.[CookieConstants.SSO_EMAIL]);
    const scope = parsed?.ticket.scope(RequestContextUtils.getTenantId() ?? null) ?? '';
    if (!parsed || !(await this.auth.verifyGrantToken(parsed.grant, { userId: parsed.ticket.provider, purpose: SsoEmailTicket.PURPOSE, scope }))) {
      return this.refuseEmail(res, SsoSignInError.INVALID_STATE);
    }
    const typed = CoercionUtils.toString(req.body?.code).replace(/\D/g, '');
    return typed ? this.signInWithCode(req, res, parsed.ticket, typed) : this.sendCode(req, res, parsed.ticket);
  }

  private async sendCode(req: Request, res: Response, ticket: SsoEmailTicket) {
    const email = this.normalizeEmail(req.body?.email);
    if (!email || !this.isValidEmail(email)) return res.status(400).json(AuthErrorCode.EMAIL_REQUIRED.body('A valid email is required'));
    const allowances = await this.codeAllowances(ticket, email);
    const before = await Promise.all(allowances.map(({ key }) => this.readLoginThrottleState(key)));
    for (const [index, { key, settings }] of allowances.entries()) {
      if (this.isVerificationResendLocked(before[index]) || this.isVerificationResendLocked(await this.recordVerificationResendAttempt(key, settings))) {
        return res.status(429).json(AuthErrorCode.TOO_MANY_ATTEMPTS.body('Too many attempts. Please try again later.'));
      }
    }
    const code = await this.codeOf(ticket).issue(email);
    if (await this.sendSignInCodeEmail({ to: email, code, minutes: SsoEmailCode.TTL_MINUTES, firstName: ticket.firstName ?? '' })) return res.json({ sent: true });
    await Promise.all(allowances.map(({ key }, index) => this.restoreVerificationResendState(key, before[index])));
    return res.status(503).json(AuthErrorCode.EMAIL_SEND_FAILED.body('The email could not be sent. Please try again later.'));
  }

  private async signInWithCode(req: Request, res: Response, ticket: SsoEmailTicket, typed: string) {
    const code = this.codeOf(ticket);
    const proved = await code.redeem(typed);
    if (proved instanceof AuthErrorCode) return res.status(400).json(proved.body('That code is not correct or no longer works.'));

    const user = await this.resolveSsoAccount(req, new SsoIdentity(proved.email, true, ticket.firstName, ticket.lastName), ticket.provider, ticket.workspaceName);
    if (user instanceof SsoSignInError) return this.refuseEmail(res, user);
    if (await this.isTwoFactorEnabled(user.id)) return this.refuseEmail(res, SsoSignInError.TWO_FACTOR);
    let loginResult;
    try {
      loginResult = await this.completeSsoSignIn(req, res, user, ticket.provider);
    } catch (error) {
      if (error instanceof WorkspaceAccessDeniedError) return this.refuseEmail(res, SsoSignInError.WORKSPACE_DENIED);
      throw error;
    }
    // From now on the provider's own ID of the person signs them in, with nothing asked.
    await this.upsertMeta(SsoAccountLink.of(ticket.provider, ticket.providerUserId).key, String(user.id));
    await code.forget();
    await Promise.all((await this.codeAllowances(ticket, proved.email)).map(({ key }) => this.clearLoginThrottleState(key)));
    res.clearCookie(CookieConstants.SSO_EMAIL, { ...this.emailTicketCookieOptions(req), maxAge: undefined });
    this.writePageHandoff(req, res, loginResult);
    const returnTo = SsoOauthState.localPath(CoercionUtils.toString(req.body?.next)) || RouteConstants.SEGMENTS.ACCOUNT;
    return res.json({ next: await this.afterSignIn(user, returnTo) });
  }

  private codeOf(ticket: SsoEmailTicket): SsoEmailCode {
    return new SsoEmailCode(this.db, this.auth, SsoAccountLink.of(ticket.provider, ticket.providerUserId).key);
  }

  /**
   * How many codes may go out: to one person at the provider as many as any "send it again" allows, and to one
   * address five a day whoever asks, because each code is also a few guesses at somebody else's mailbox.
   */
  private async codeAllowances(ticket: SsoEmailTicket, email: string): Promise<Array<{ key: string; settings: ILoginThrottleSettings }>> {
    const settings = await this.getVerificationResendThrottleSettings();
    const day = 24 * 60;
    return [
      { key: this.getVerificationResendThrottleKey(SsoAccountLink.of(ticket.provider, ticket.providerUserId).key, 'code'), settings },
      { key: this.getVerificationResendThrottleKey(email, 'code'), settings: { ...settings, threshold: 6, windowMinutes: day, lockoutMinutes: day } },
    ];
  }

  private refuseEmail(res: Response, error: SsoSignInError) {
    return res.status(error.status).json({ error: error.value });
  }
}
