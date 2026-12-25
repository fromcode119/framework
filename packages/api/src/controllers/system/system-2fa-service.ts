/** SystemTwoFactorService — 2FA management endpoints. Extracted from SystemController (ARC-007). */
import { Request, Response } from 'express';
import { promises as fs } from 'fs';
import path from 'path';
import { AccountSecurityRows, ApplicationUrlUtils, FrameworkEmailSenderService, Logger, SystemConstants, SecretService } from '@fromcode119/core';
import { FrameworkEmailSender } from '@fromcode119/core';
import { createHash, randomBytes } from 'crypto';
import * as speakeasy from 'speakeasy';
import * as QRCode from 'qrcode';
import { Schema } from '@fromcode119/database';
import { AuthUtils } from '@api/utils/auth';
import { UserManagementService } from '@api/services/user-management-service';
import { RequestParamUtils } from '@api/utils/request-param-utils';
import { TenantUserScope } from '@api/services/request/tenant-user-scope';
import { TwoFactorRecoveryCodes } from '@api/controllers/system/two-factor-recovery-codes';
import { SecurityNotificationEvent } from '@api/controllers/auth/enums/security-notification-event.enum';

export class SystemTwoFactorService {
  private readonly logger = new Logger({ namespace: 'System2FA' });

  private readonly recovery: TwoFactorRecoveryCodes;

  constructor(
    private readonly db: any,
    private readonly emailGetter: () => { send: (opts: any) => Promise<any> },
    private readonly users: UserManagementService,
    /** Reads the operator-configured sender — see {@link FrameworkEmailSenderService}. */
    private readonly integrations: { getConfig(type: string): Promise<any> },
  ) {
    this.recovery = new TwoFactorRecoveryCodes(db, this.logger, integrations, emailGetter);
  }

  async getTwoFactorStatus(req: Request, res: Response) {
    try {
      const userId = RequestParamUtils.relationId(req, res, 'user');
      if (userId === null) return;
      if (await this.refused(req, res, userId, false)) return;
      res.json(await this.getStatusForUser(userId));
    } catch (e: any) { res.status(this.resolveErrorStatus(e)).json({ error: e.message }); }
  }

  async setup2FA(req: Request, res: Response) {
    try {
      const userId = RequestParamUtils.relationId(req, res, 'user');
      if (userId === null) return;
      if (await this.refused(req, res, userId, true)) return;
      res.json(await this.setupForUser(userId));
    } catch (e: any) { res.status(this.resolveErrorStatus(e)).json({ error: e.message }); }
  }

  async verify2FA(req: Request, res: Response) {
    try {
      const userId = RequestParamUtils.relationId(req, res, 'user');
      if (userId === null) return;
      if (await this.refused(req, res, userId, true)) return;
      const { token } = req.body;
      if (!token) return res.status(400).json({ error: 'Token is required' });
      res.json(await this.verifyForUser(userId, String(token)));
    } catch (e: any) { res.status(this.resolveErrorStatus(e)).json({ error: e.message }); }
  }

  async regenerateRecoveryCodes(req: Request, res: Response) {
    try {
      const userId = RequestParamUtils.relationId(req, res, 'user');
      if (userId === null) return;
      if (await this.refused(req, res, userId, true)) return;
      res.json(await this.regenerateRecoveryCodesForUser(userId));
    } catch (e: any) { res.status(this.resolveErrorStatus(e)).json({ error: e.message }); }
  }

  async disable2FA(req: Request, res: Response) {
    try {
      const userId = RequestParamUtils.relationId(req, res, 'user');
      if (userId === null) return;
      if (await this.refused(req, res, userId, true)) return;
      res.json(await this.disableForUser(userId));
    } catch (e: any) { res.status(this.resolveErrorStatus(e)).json({ error: e.message }); }
  }

  /**
   * A site's administrator reaches the second factor of its own members only, and changes it only where the site
   * owns the account (`TenantUserScope.mayEditIdentity`): the factor guards the sign-in on every site.
   */
  private async refused(req: Request, res: Response, userId: number, change: boolean): Promise<boolean> {
    const scope = await TenantUserScope.of(req, this.db);
    if (!scope.allows(userId)) {
      res.status(404).json({ error: 'User not found' });
      return true;
    }
    if (change && !scope.mayEditIdentity(userId)) {
      res.status(403).json({ error: 'This account is used outside this site. Only a platform administrator can change its two-factor sign-in.' });
      return true;
    }
    return false;
  }

  async getStatusForUser(userId: number): Promise<{ enabled: boolean; recoveryCodesRemaining: number; enrollmentAllowed: boolean }> {
    const [enabledKey, codesKey] = [`user:${userId}:2fa_enabled`, this.recovery.getRecoveryCodesKey(userId)];
    const rows = await AccountSecurityRows.readTogether(this.db, [enabledKey, codesKey]);
    const recoveryCodes = this.recovery.recordsOf(rows.get(codesKey));
    return {
      enabled: rows.get(enabledKey)?.value === 'true',
      recoveryCodesRemaining: recoveryCodes.filter((entry) => !entry.usedAt).length,
      // Said up front, so a screen does not offer a setup the next call refuses.
      enrollmentAllowed: await this.isEnrollmentAllowed(),
    };
  }

  /** New enrolment follows the platform `two_factor_enabled` toggle (admin Settings → Security); only an explicit "false" closes it. */
  private async isEnrollmentAllowed(): Promise<boolean> {
    const globalToggle = await this.db.findOne(SystemConstants.TABLE.META, { key: SystemConstants.META_KEY.TWO_FACTOR_ENABLED });
    return !(globalToggle && String(globalToggle.value).trim().toLowerCase() === 'false');
  }

  async setupForUser(userId: number): Promise<{ secret: string; qrCode: string }> {
    // Existing 2FA users are unaffected (verify/disable still work); only NEW setup is gated.
    if (!(await this.isEnrollmentAllowed())) {
      throw new Error('Two-factor authentication is disabled by the administrator.');
    }

    const user = await this.users.getUser(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const issuer = await this.recovery.resolveFrameworkAppName();
    const secret = speakeasy.generateSecret({ name: `${issuer} (${user.email})`, length: 32 });
    const qrCode = await QRCode.toDataURL(secret.otpauth_url!);
    const key = `user:${userId}:totp_secret_pending`;
    const encryptedSecret = SecretService.encrypt(secret.base32);
    await AccountSecurityRows.write(this.db, key, encryptedSecret);

    return { secret: secret.base32, qrCode };
  }

  async verifyForUser(userId: number, token: string): Promise<{ success: true; message: string; recoveryCodes: string[] }> {
    const secretRow = await AccountSecurityRows.read(this.db, `user:${userId}:totp_secret_pending`);
    if (!secretRow) {
      throw new Error('2FA setup not initiated. Please start setup first.');
    }

    const totpSecret = SecretService.decrypt(secretRow.value);
    const verified = speakeasy.totp.verify({ secret: totpSecret, encoding: 'base32', token, window: 1 });
    if (!verified) {
      throw new Error('Invalid verification code');
    }

    await AccountSecurityRows.write(this.db, `user:${userId}:totp_secret`, secretRow.value);
    await AccountSecurityRows.write(this.db, `user:${userId}:2fa_enabled`, 'true');
    // A new enrolment: codes an earlier one left in this site must not take these.
    await AccountSecurityRows.delete(this.db, this.recovery.getRecoveryCodesKey(userId));
    const recoveryCodes = this.generateRecoveryCodes();
    await this.writeRecoveryCodeRecords(userId, recoveryCodes.map((code) => ({ hash: this.hashRecoveryCode(code), usedAt: null, createdAt: new Date().toISOString() })));
    await AccountSecurityRows.delete(this.db, `user:${userId}:totp_secret_pending`);
    await this.sendSecurityNotification({ userId, event: SecurityNotificationEvent.TWO_FACTOR_ENABLED });
    return { success: true, message: '2FA enabled successfully', recoveryCodes };
  }

  async regenerateRecoveryCodesForUser(userId: number): Promise<{ success: true; recoveryCodes: string[] }> {
    const enabledRow = await AccountSecurityRows.read(this.db, `user:${userId}:2fa_enabled`);
    if (enabledRow?.value !== 'true') {
      throw new Error('2FA must be enabled before recovery codes can be generated.');
    }

    const recoveryCodes = this.generateRecoveryCodes();
    await this.writeRecoveryCodeRecords(userId, recoveryCodes.map((code) => ({ hash: this.hashRecoveryCode(code), usedAt: null, createdAt: new Date().toISOString() })));
    return { success: true, recoveryCodes };
  }

  async disableForUser(userId: number): Promise<{ success: true; message: string }> {
    await AccountSecurityRows.delete(this.db, `user:${userId}:2fa_enabled`);
    await AccountSecurityRows.delete(this.db, `user:${userId}:totp_secret`);
    await AccountSecurityRows.delete(this.db, `user:${userId}:totp_secret_pending`);
    await AccountSecurityRows.delete(this.db, this.recovery.getRecoveryCodesKey(userId));
    await this.sendSecurityNotification({ userId, event: SecurityNotificationEvent.TWO_FACTOR_DISABLED });
    return { success: true, message: '2FA disabled successfully' };
  }

  /**
   * Prove possession before a sensitive self-service change (e.g. turning 2FA off): a CURRENT
   * code from the ACTIVE secret, or an unused recovery code (consumed on success). Without this,
   * anyone holding an unlocked signed-in device could silently strip the account's second factor.
   * No-op when 2FA is not enabled.
   */
  async assertActiveToken(userId: number, token: string): Promise<void> {
    const enabledRow = await AccountSecurityRows.read(this.db, `user:${userId}:2fa_enabled`);
    if (enabledRow?.value !== 'true') return;
    const clean = String(token || '').trim();
    if (!clean) throw new Error('Your current 6-digit code is required.');
    const secretRow = await AccountSecurityRows.read(this.db, `user:${userId}:totp_secret`);
    if (secretRow) {
      const totpSecret = SecretService.decrypt(secretRow.value);
      if (speakeasy.totp.verify({ secret: totpSecret, encoding: 'base32', token: clean, window: 1 })) return;
    }
    // Recovery-code fallback — a valid unused code is consumed so it can't be replayed.
    const records = await this.readRecoveryCodeRecords(userId);
    const hash = this.hashRecoveryCode(clean);
    const hit = records.find((r) => !r.usedAt && r.hash === hash);
    if (hit) {
      hit.usedAt = new Date().toISOString();
      await this.writeRecoveryCodeRecords(userId, records);
      return;
    }
    throw new Error('That code didn’t work — use the current one from your authenticator, or a recovery code.');
  }

  /** @see TwoFactorRecoveryCodes.generateRecoveryCodes */
  generateRecoveryCodes(...args: Parameters<TwoFactorRecoveryCodes["generateRecoveryCodes"]>): ReturnType<TwoFactorRecoveryCodes["generateRecoveryCodes"]> {
    return this.recovery.generateRecoveryCodes(...args);
  }

  /** @see TwoFactorRecoveryCodes.hashRecoveryCode */
  hashRecoveryCode(...args: Parameters<TwoFactorRecoveryCodes["hashRecoveryCode"]>): ReturnType<TwoFactorRecoveryCodes["hashRecoveryCode"]> {
    return this.recovery.hashRecoveryCode(...args);
  }

  /** @see TwoFactorRecoveryCodes.readRecoveryCodeRecords */
  readRecoveryCodeRecords(...args: Parameters<TwoFactorRecoveryCodes["readRecoveryCodeRecords"]>): ReturnType<TwoFactorRecoveryCodes["readRecoveryCodeRecords"]> {
    return this.recovery.readRecoveryCodeRecords(...args);
  }

  /** @see TwoFactorRecoveryCodes.writeRecoveryCodeRecords */
  writeRecoveryCodeRecords(...args: Parameters<TwoFactorRecoveryCodes["writeRecoveryCodeRecords"]>): ReturnType<TwoFactorRecoveryCodes["writeRecoveryCodeRecords"]> {
    return this.recovery.writeRecoveryCodeRecords(...args);
  }

  /** @see TwoFactorRecoveryCodes.getMetaValue */
  getMetaValue(...args: Parameters<TwoFactorRecoveryCodes["getMetaValue"]>): ReturnType<TwoFactorRecoveryCodes["getMetaValue"]> {
    return this.recovery.getMetaValue(...args);
  }

  /** @see TwoFactorRecoveryCodes.sendSecurityNotification */
  sendSecurityNotification(...args: Parameters<TwoFactorRecoveryCodes["sendSecurityNotification"]>): ReturnType<TwoFactorRecoveryCodes["sendSecurityNotification"]> {
    return this.recovery.sendSecurityNotification(...args);
  }

  /** @see TwoFactorRecoveryCodes.resolveErrorStatus */
  resolveErrorStatus(...args: Parameters<TwoFactorRecoveryCodes["resolveErrorStatus"]>): ReturnType<TwoFactorRecoveryCodes["resolveErrorStatus"]> {
    return this.recovery.resolveErrorStatus(...args);
  }

}
