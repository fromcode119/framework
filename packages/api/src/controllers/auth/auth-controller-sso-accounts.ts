import { Request, Response } from 'express';
import { randomBytes } from 'crypto';
import { AccountDirectory, AccountScope, NetworkAddressUtils, SystemConstants } from '@fromcode119/core';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';
import { SsoSignInError } from '@api/controllers/auth/sso/enums/sso-sign-in-error.enum';
import { SsoAccountLink } from '@api/controllers/auth/sso/sso-account-link';
import { SsoIdentity } from '@api/controllers/auth/sso/sso-identity';
import { AuthControllerPolicy } from '@api/controllers/auth/auth-controller-policy';
import { AuthControllerRegistration } from '@api/controllers/auth/auth-controller-registration';

/** Which account a provider's identity signs in to, opening one where the site accepts new accounts. */
export class AuthControllerSsoAccounts extends AuthControllerRegistration {
  /**
   * The account a provider's identity signs into, or why it may not.
   *
   * The email is what joins a provider identity to an account here, so it counts only when the provider
   * vouches for it: an address the provider did not verify would let anyone who can type it into a
   * provider profile sign in as its owner. An existing account with that address is signed in (never
   * duplicated); otherwise a customer account is created, but only where registration is open. An
   * existing account that is not yet a member of this storefront's site joins it only there, too.
   */
  protected async resolveSsoAccount(req: Request, identity: SsoIdentity, provider: string, workspaceName = ''): Promise<any | SsoSignInError> {
    if (!(await this.isFrontendAuthEnabledForRequest(req))) return SsoSignInError.SIGN_IN_DISABLED;
    if (identity.providerUserId) return this.resolveLinkedAccount(req, identity, provider, workspaceName);
    if (!identity.emailVerified || !identity.email || !this.isValidEmail(identity.email)) return SsoSignInError.UNVERIFIED_EMAIL;

    let user = await AccountDirectory.findByEmail(this.db, identity.email);
    if (!user) { const team = await this.provenTeamAccount(req, identity.email); if (team) return team; }
    if (!user) {
      if (!(await this.isFrontendRegistrationEnabledForRequest(req))) return SsoSignInError.REGISTRATION_CLOSED;
      if (await this.signUpNeedsDetails(req, workspaceName)) return SsoSignInError.NO_ACCOUNT;
      user = await this.openSsoAccount(identity, provider);
      // Owed as the password sign-up owes it; the provider proved the address, so `completeSsoSignIn` creates it.
      await this.pendingWorkspaces?.oweOnSignUp(user.id, AuthControllerPolicy.storefrontSiteId(req), workspaceName);
    }

    const refused = (await this.refuseSsoAccount(req, user)) ?? (await this.refuseJoiningWithoutDetails(req, user, identity.email, workspaceName));
    if (refused) return refused;
    await this.setEmailVerified(user.id, true);
    await this.setEmailProven(user.id, identity.email);
    await this.joinStorefrontSite(req, user.id);
    return user;
  }

  /**
   * The account behind a provider that does not vouch for addresses, found by the provider's own ID of the
   * person. The first time, an account is opened and its address must be confirmed by the emailed link; only
   * then does the ID sign it in. An address that already has an account is never joined to it: anyone can
   * write somebody else's address on such a profile.
   */
  private async resolveLinkedAccount(req: Request, identity: SsoIdentity, provider: string, workspaceName: string): Promise<any | SsoSignInError> {
    const link = SsoAccountLink.of(provider, identity.providerUserId);
    const linkedId = await link.userId(this.db);
    const linked = linkedId ? await this.db.findOne(SystemConstants.TABLE.USERS, { id: linkedId }) : null;
    if (linked) {
      const refused = await this.refuseSsoAccount(req, linked);
      if (refused) return refused;
      if (await this.requiresEmailVerification(linked.id)) return this.askToConfirm(req, linked);
      await this.joinStorefrontSite(req, linked.id);
      return linked;
    }

    if (!identity.email || !this.isValidEmail(identity.email)) return SsoSignInError.NO_EMAIL;
    const existing = await AccountDirectory.findByEmail(this.db, identity.email);
    if (existing) {
      const waiting = (await link.isPendingFor(this.db, existing.id)) && (await this.requiresEmailVerification(existing.id));
      if (!waiting) return SsoSignInError.ACCOUNT_EXISTS;
      return (await this.refuseSsoAccount(req, existing)) ?? this.askToConfirm(req, existing);
    }
    if (!(await this.isFrontendRegistrationEnabledForRequest(req))) return SsoSignInError.REGISTRATION_CLOSED;
    if (await this.signUpNeedsDetails(req, workspaceName)) return SsoSignInError.NO_ACCOUNT;
    const user = await this.openSsoAccount(identity, provider);
    await this.setEmailVerified(user.id, false);
    await this.upsertMeta(SsoAccountLink.pendingKey(user.id), link.key);
    await this.joinStorefrontSite(req, user.id);
    await this.pendingWorkspaces?.oweOnSignUp(user.id, AuthControllerPolicy.storefrontSiteId(req), workspaceName);
    return this.askToConfirm(req, user);
  }

  /** Sends the confirmation link, within the allowance "send it again" has, and says what to tell the visitor. */
  private async askToConfirm(req: Request, user: any): Promise<SsoSignInError> {
    const email = this.normalizeEmail(user.email);
    const throttleKey = this.getVerificationResendThrottleKey(email, NetworkAddressUtils.resolveClientIp(req) || '');
    const before = await this.readLoginThrottleState(throttleKey);
    if (this.isVerificationResendLocked(before)) return SsoSignInError.CONFIRM_EMAIL;
    const after = await this.recordVerificationResendAttempt(throttleKey, await this.getVerificationResendThrottleSettings());
    if (this.isVerificationResendLocked(after)) return SsoSignInError.CONFIRM_EMAIL;
    const verification = await this.issueEmailVerificationToken(user.id, email);
    const verificationUrl = await this.buildEmailVerificationUrl(req, verification.token);
    if (await this.sendVerificationEmail({ to: email, verificationUrl, firstName: this.readUserFirstName(user) })) return SsoSignInError.CONFIRM_EMAIL;
    await this.restoreVerificationResendState(throttleKey, before);
    return SsoSignInError.EMAIL_NOT_SENT;
  }

  /** A new customer account with a password nobody knows: the person signs in through the provider, or resets it. */
  private async openSsoAccount(identity: SsoIdentity, provider: string): Promise<any> {
    const hashedPassword = await this.auth.hashPassword(randomBytes(24).toString('hex'));
    const user = await this.db.insert(SystemConstants.TABLE.USERS, {
      email: identity.email, password: hashedPassword, roles: ['customer'],
      firstName: identity.firstName, lastName: identity.lastName,
    });
    await this.setUserAccountStatus(user.id, AccountStatus.ACTIVE);
    await this.setForcePasswordReset(user.id, false);
    await this.pushPasswordHistory(user.id, hashedPassword);
    await this.upsertMeta(this.getPasswordChangedAtKey(user.id), new Date().toISOString());
    this.manager.hooks.emit('auth:user:registered', { userId: user.id, email: identity.email, context: { ssoProvider: provider } });
    return user;
  }

  /** Why an existing account may not sign in here, or null when it may. */
  private async refuseSsoAccount(req: Request, user: any): Promise<SsoSignInError | null> {
    if ((await this.getUserAccountStatus(user.id)) !== AccountStatus.ACTIVE) return SsoSignInError.ACCOUNT_INACTIVE;
    // An account from ANOTHER site signing in here would join this site as a customer — that is signing
    // up, so it follows this site's registration setting exactly as a new account does.
    if (!AccountScope.isCircle(user.account_scope) && !(await this.belongsToStorefrontSite(req, user.id)) && !(await this.isFrontendRegistrationEnabledForRequest(req))) {
      return SsoSignInError.REGISTRATION_CLOSED;
    }
    return null;
  }

  /**
   * Whether this site sells a website that people build before its owner sees it, and the visitor came without
   * the name it is made under: they pressed a provider on the sign-in page. Opening an account there would
   * order a website nobody asked for, under the wrong address if they simply picked another profile.
   */
  private async signUpNeedsDetails(req: Request, workspaceName: string): Promise<boolean> {
    if (workspaceName) return false;
    const offer = await this.pendingWorkspaces?.offerFor(AuthControllerPolicy.storefrontSiteId(req));
    return Boolean(offer?.enabled && offer.held);
  }

  /** The same for an account of another site: joining this one is signing up. Someone on a sold workspace's team is at home here. */
  private async refuseJoiningWithoutDetails(req: Request, user: any, email: string, workspaceName: string): Promise<SsoSignInError | null> {
    if (AccountScope.isCircle(user.account_scope) || !(await this.signUpNeedsDetails(req, workspaceName))) return null;
    if ((await this.belongsToStorefrontSite(req, user.id)) || (await this.soldWorkspaceTeamAccount(req, email))) return null;
    return SsoSignInError.NO_ACCOUNT;
  }

  /** Issues the session for an account a provider signed in, and records it. */
  protected async completeSsoSignIn(req: Request, res: Response, user: any, provider: string) {
    const email = this.normalizeEmail(user.email);
    // Before the session, as a password sign-in does, so the session already administers the workspace.
    await this.pendingWorkspaces?.settle(String(user.id), email, this.getRequestHostAndProto(req));
    const loginResult = await this.issueLoginSession(req, res, user);
    await this.clearLoginThrottleState(this.getLoginThrottleKey(email, NetworkAddressUtils.resolveClientIp(req) || ''));
    await this.manager.writeLog(
      'INFO',
      `SSO login for ${email} via ${provider}`,
      'system',
      { event: 'auth.login.provider', userId: user.id, email, provider, ip: NetworkAddressUtils.resolveClientIp(req) }
    ).catch(() => {});
    return loginResult;
  }
}
