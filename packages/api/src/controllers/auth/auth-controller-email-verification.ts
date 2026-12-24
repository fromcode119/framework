import { SsoAccountLink } from '@api/controllers/auth/sso/sso-account-link';
import { TwoFactorMethod, AccountSecurityRows } from '@fromcode119/core';
import { TokenErrorReason } from '@api/controllers/auth/enums/token-error-reason.enum';
import * as speakeasy from 'speakeasy';
import { Request, Response } from 'express';
import { randomBytes } from 'crypto';
import { NetworkAddressUtils, SystemConstants, SecretService } from '@fromcode119/core';
import { AuthControllerPolicy } from '@api/controllers/auth/auth-controller-policy';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';
import { SsoSignInError } from '@api/controllers/auth/sso/enums/sso-sign-in-error.enum';
import { CoercionUtils } from '@fromcode119/core';

/**
 * Email-verification tokens, 2FA recovery codes, and the non-password 2FA
 * challenge. Extracted from AuthControllerTokenSupport to keep each layer under
 * the file-size limit; AuthControllerTokenSupport extends this class so all
 * protected helpers remain available unchanged across the controller chain.
 */
export class AuthControllerEmailVerification extends AuthControllerPolicy {
  protected verifyTOTP(secret: string, token: string): boolean {
    try {
      return speakeasy.totp.verify({
        secret,
        encoding: 'base32',
        token,
        window: 1
      });
    } catch (e) {
      this.logger.error(`[AuthController] TOTP verification failed: ${e}`);
      return false;
    }
  }

  protected getRecoveryCodesKey(userId: number) {
    return `user:${userId}:2fa_recovery_codes`;
  }

  protected getEmailVerifiedKey(userId: number) {
    return `user:${userId}:email_verified`;
  }

  protected getEmailVerifyTokenHashKey(userId: number) {
    return `user:${userId}:email_verify_token_hash`;
  }

  protected getEmailVerifyTokenExpiresKey(userId: number) {
    return `user:${userId}:email_verify_token_expires_at`;
  }

  protected getEmailVerifyTokenKey(tokenHash: string) {
    return `auth:verify_email_token:${tokenHash}`;
  }

  protected async setEmailVerified(userId: number, verified: boolean) {
    await this.upsertMeta(this.getEmailVerifiedKey(userId), verified ? 'true' : 'false');
    // Proved some other way than by the link we sent: a provider profile that only claimed the address is not joined.
    if (verified) await this.deleteMeta(SsoAccountLink.pendingKey(userId));
  }

  /**
   * Whether the PERSON proved this account's address themselves — through the emailed link or a sign-in
   * provider that vouched for it. Unlike {@link isEmailVerified}, an account nothing was asked of and an
   * address an operator confirmed by hand do not count: this is what lets one account speak for the
   * other account with the same address.
   */
  protected async isEmailProven(userId: number, email: string): Promise<boolean> {
    const row = await this.readMetaRow(this.getEmailProvenKey(userId));
    const address = this.normalizeEmail(email);
    // The proof names the address it proved: an account whose email changed since proves nothing.
    return !!address && this.normalizeEmail(String(row?.value || '')) === address;
  }

  protected async setEmailProven(userId: number, email: string): Promise<void> {
    await this.upsertMeta(this.getEmailProvenKey(userId), this.normalizeEmail(email));
  }

  protected getEmailProvenKey(userId: number) {
    return `user:${userId}:email_proven`;
  }

  protected async isEmailVerified(userId: number): Promise<boolean> {
    const row = await this.readMetaRow(this.getEmailVerifiedKey(userId));
    if (!row) return true;
    return String(row.value || '').trim().toLowerCase() === 'true';
  }

  protected async requiresEmailVerification(userId: number): Promise<boolean> {
    const row = await this.readMetaRow(this.getEmailVerifiedKey(userId));
    if (!row) return false;
    return String(row.value || '').trim().toLowerCase() !== 'true';
  }

  protected async issueEmailVerificationToken(
    userId: number,
    email: string,
    context?: Record<string, any>
  ): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(token);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const previousTokenHash = String((await this.getMetaValue(this.getEmailVerifyTokenHashKey(userId))) || '').trim();
    // A link sent again carries on what the sign-up said: whoever listens for the confirmation is told the same.
    const carried = context ?? (previousTokenHash ? CoercionUtils.toObject(CoercionUtils.toParsedObject(await this.getMetaValue(this.getEmailVerifyTokenKey(previousTokenHash))).context) : {});
    if (previousTokenHash && previousTokenHash !== tokenHash) {
      await this.deleteMeta(this.getEmailVerifyTokenKey(previousTokenHash));
    }

    const payload = {
      userId,
      email,
      expiresAt: expiresAt.toISOString(),
      context: Object.keys(carried).length ? carried : undefined
    };

    await this.upsertMeta(this.getEmailVerifyTokenKey(tokenHash), JSON.stringify(payload));
    await this.upsertMeta(this.getEmailVerifyTokenHashKey(userId), tokenHash);
    await this.upsertMeta(this.getEmailVerifyTokenExpiresKey(userId), expiresAt.toISOString());
    await this.setEmailVerified(userId, false);

    return { token, expiresAt };
  }

  protected async consumeEmailVerificationToken(token: string): Promise<{
    ok: boolean;
    reason?: TokenErrorReason;
    userId?: number;
    email?: string;
    context?: Record<string, any>;
  }> {
    const tokenHash = this.hashToken(token);
    const tokenKey = this.getEmailVerifyTokenKey(tokenHash);
    const row = await this.readMetaRow(tokenKey);
    if (!row?.value) {
      return { ok: false, reason: TokenErrorReason.INVALID };
    }

    let payload: any = null;
    try {
      payload = JSON.parse(String(row.value));
    } catch {
      return { ok: false, reason: TokenErrorReason.INVALID };
    }

    const userId = Number(payload?.userId || 0);
    const email = this.normalizeEmail(payload?.email);
    const expiresAt = new Date(String(payload?.expiresAt || 0));
    if (!userId || !email || Number.isNaN(expiresAt.getTime())) {
      return { ok: false, reason: TokenErrorReason.INVALID };
    }

    if (expiresAt.getTime() < Date.now()) {
      await this.deleteMeta(tokenKey);
      await this.deleteMeta(this.getEmailVerifyTokenHashKey(userId));
      await this.deleteMeta(this.getEmailVerifyTokenExpiresKey(userId));
      return { ok: false, reason: TokenErrorReason.EXPIRED };
    }

    const linkKey = await SsoAccountLink.pendingOf(this.db, userId);
    await this.setEmailVerified(userId, true);
    await this.setEmailProven(userId, email);
    if (linkKey) await this.upsertMeta(linkKey, String(userId));
    await this.deleteMeta(tokenKey);
    await this.deleteMeta(this.getEmailVerifyTokenHashKey(userId));
    await this.deleteMeta(this.getEmailVerifyTokenExpiresKey(userId));

    return {
      ok: true,
      userId,
      email,
      context: payload?.context && typeof payload.context === 'object' ? payload.context : undefined
    };
  }

  protected async consumeRecoveryCode(userId: number, code: string): Promise<boolean> {
    const row = await this.readMetaRow(this.getRecoveryCodesKey(userId));
    const raw = String(row?.value || '').trim();
    if (!raw) return false;

    let records: Array<{ hash: string; usedAt?: string | null; createdAt?: string }> = [];
    try {
      const parsed = JSON.parse(raw);
      records = Array.isArray(parsed) ? parsed : [];
    } catch {
      return false;
    }

    const targetHash = this.hashRecoveryCode(code);
    const targetIndex = records.findIndex((entry) => entry?.hash === targetHash && !entry?.usedAt);
    if (targetIndex < 0) return false;

    records.splice(targetIndex, 1);
    await AccountSecurityRows.write(this.db, this.getRecoveryCodesKey(userId), JSON.stringify(records));
    return true;
  }

  /**
   * Enforces an account's app-level 2FA on a non-password login path (SSO).
   * Mirrors the password login challenge: when 2FA is enabled and no token was
   * provided, responds with `requiresTwoFactor` so the client re-submits with
   * `totpToken`/`recoveryCode`; on a bad token responds 401.
   * Returns true when the caller may issue the session; false when a response
   * has already been sent.
   */
  protected async isTwoFactorEnabled(userId: string | number): Promise<boolean> {
    return (await this.readMetaRow(`user:${userId}:2fa_enabled`))?.value === 'true';
  }

  protected async enforceTwoFactorChallenge(req: Request, res: Response, user: any): Promise<boolean> {
    if (!(await this.isTwoFactorEnabled(user.id))) return true;

    const totpToken = CoercionUtils.toString(req.body?.totpToken);
    const recoveryCode = CoercionUtils.toString(req.body?.recoveryCode);

    if (!totpToken && !recoveryCode) {
      res.status(200).json({
        requiresTwoFactor: true,
        message: 'Please provide your 2FA token or recovery code'
      });
      return false;
    }

    let verified = false;
    let method: TwoFactorMethod | null = null;

    if (totpToken) {
      const secretRow = await this.readMetaRow(`user:${user.id}:totp_secret`);
      if (secretRow?.value && this.verifyTOTP(SecretService.decrypt(secretRow.value), totpToken)) {
        verified = true;
        method = TwoFactorMethod.TOTP;
      }
    }

    if (!verified && recoveryCode) {
      if (await this.consumeRecoveryCode(user.id, recoveryCode)) {
        verified = true;
        method = TwoFactorMethod.RECOVERY;
      }
    }

    if (!verified) {
      await this.manager.writeLog(
        'WARN',
        `Failed 2FA attempt for ${user.email}`,
        'system',
        { event: 'auth.twoFactor.failed', email: user.email, userId: user.id, ip: NetworkAddressUtils.resolveClientIp(req) }
      ).catch(() => {});
      res.status(401).json({ error: 'Invalid 2FA token or recovery code' });
      return false;
    }

    await this.manager.writeLog(
      'INFO',
      `Successful 2FA challenge (${method}) for ${user.email}`,
      'system',
      { event: 'auth.twoFactor.success', userId: user.id, email: user.email, ip: NetworkAddressUtils.resolveClientIp(req), method }
    ).catch(() => {});
    return true;
  }

  /**
   * The console account of someone on the team of a workspace this site sold, for an address a provider
   * proved, or null. They sign in with it as with a password, never with a second customer account and a
   * workspace of its own; they hold nothing on the site, so its registration setting and joining do not apply.
   */
  protected async provenTeamAccount(req: Request, email: string): Promise<any | SsoSignInError | null> {
    const account = await this.soldWorkspaceTeamAccount(req, email);
    if (!account) return null;
    if ((await this.getUserAccountStatus(account.id)) !== AccountStatus.ACTIVE) return SsoSignInError.ACCOUNT_INACTIVE;
    await this.setEmailVerified(account.id, true);
    await this.setEmailProven(account.id, email);
    return account;
  }
}
