import { WorkspaceAccessDeniedError } from '@api/services/request/workspace-access-denied-error';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';
import { TwoFactorMethod, AccountDirectory } from '@fromcode119/core';
import { Request, Response } from 'express';
import { AuthErrorCode } from '@api/controllers/auth/enums/auth-error-code.enum';
import { SecretService } from '@fromcode119/core';
import { NetworkAddressUtils, SystemConstants } from '@fromcode119/core';
import { AuthControllerSetup } from '@api/controllers/auth/auth-controller-setup';
import { InitialSetupPreferences } from '@api/controllers/auth/initial-setup-preferences';
import { GatewayReloadClient } from '@api/services/tenants/gateway-reload-client';
import { SetupMode } from '@fromcode119/core';
import { SecurityNotificationEvent } from '@api/controllers/auth/enums/security-notification-event.enum';
import { KnownSignInSource } from '@api/controllers/auth/known-sign-in-source';

export class AuthControllerLifecycle extends AuthControllerSetup {

  async getStatus(req: Request, res: Response) {
    try {
      const initialized = (await this.db.count(SystemConstants.TABLE.USERS)) > 0;

      if (!initialized) {
        this.clearAuthCookies(req, res);
      }

      res.json({ initialized });
    } catch (error) {
      this.logger.error(`[AuthController] Initialization status read failed: ${error}`);
      res.status(503).json({ error: 'Initialization status is temporarily unavailable' });
    }
  }

  async login(req: Request, res: Response) {
    const { password, totpToken, recoveryCode, captchaToken } = req.body || {};
    const email = this.normalizeEmail(req.body?.email);
    const throttleKey = this.getLoginThrottleKey(email, NetworkAddressUtils.resolveClientIp(req) || '');
    const throttleSettings = await this.getLoginThrottleSettings();
    const throttleState = await this.readLoginThrottleState(throttleKey);
    const addressKey = this.getAddressThrottleKey(NetworkAddressUtils.resolveClientIp(req) || '');
    const addressState = addressKey ? await this.readLoginThrottleState(addressKey) : { count: 0 };

    try {
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password required', code: AuthErrorCode.CREDENTIALS_REQUIRED.value });
      }

      if (this.isLoginLocked(throttleState) || this.isLoginLocked(addressState)) {
        const lockedUntil = (this.isLoginLocked(throttleState) ? throttleState : addressState).lockedUntil || null;
        // Written down like every other refusal: without it the Activity log shows the failures that
        // caused the lock and then nothing, and nobody can tell why the person still could not sign in.
        await this.manager.writeLog('WARN', `Blocked login for ${email} (Locked After Failed Attempts)`, 'system', {
          event: 'auth.login.locked', email, ip: NetworkAddressUtils.resolveClientIp(req), lockedUntil
        }).catch(() => {});
        return res.status(429).json({
          error: 'Too many failed login attempts. Please try again later.', code: AuthErrorCode.TOO_MANY_ATTEMPTS.value, lockedUntil
        });
      }

      if (this.requiresCaptcha(throttleState, throttleSettings) && !String(captchaToken || '').trim()) {
        return res.status(400).json({
          error: 'Captcha verification is required for this login attempt.', code: AuthErrorCode.CAPTCHA_REQUIRED.value,
          requiresCaptcha: true
        });
      }

      if (this.requiresCaptcha(throttleState, throttleSettings) && String(captchaToken || '').trim()) {
        try {
          const captchaResult: any = await this.manager.hooks.call('auth:captcha:verify', {
            token: String(captchaToken || '').trim(),
            ip: NetworkAddressUtils.resolveClientIp(req),
            email
          });
          if (captchaResult && captchaResult.valid === false) {
            return res.status(400).json({
              error: captchaResult.message || 'Captcha verification failed.', code: AuthErrorCode.CAPTCHA_FAILED.value,
              requiresCaptcha: true
            });
          }
        } catch (captchaError: any) {
          return res.status(400).json({
            error: captchaError?.message || 'Captcha verification failed.', code: AuthErrorCode.CAPTCHA_FAILED.value,
            requiresCaptcha: true
          });
        }
      }

      const user = await AccountDirectory.findByEmail(this.db, email)
        ?? await AccountDirectory.findOnSite(this.db, email, WorkspaceHostService.customerConsoleOf(req))
        ?? await this.soldWorkspaceTeamAccount(req, email);

      if (user) {
        const status = await this.getUserAccountStatus(user.id);
        if (status === AccountStatus.SUSPENDED) {
          await this.recordLoginFailure(throttleKey, throttleSettings, addressKey);
          await this.manager.writeLog('WARN', `Blocked login for suspended account: ${email}`, 'system', {
            event: 'auth.login.suspended',
            userId: user.id,
            email,
            ip: NetworkAddressUtils.resolveClientIp(req)
          }).catch(() => {});
          return res.status(403).json({
            error: 'Account is suspended. Please contact support.', code: AuthErrorCode.ACCOUNT_SUSPENDED.value
          });
        }

        const isMatch = await this.auth.comparePassword(String(password), user.password || '');
        if (!isMatch) {
          await this.recordLoginFailure(throttleKey, throttleSettings, addressKey);
          await this.manager.writeLog(
            'WARN',
            `Failed login attempt for ${email} (Invalid Password)`,
            'system',
            { event: 'auth.login.badPassword', email, ip: NetworkAddressUtils.resolveClientIp(req) }
          ).catch(() => {});
          return res.status(401).json({ error: 'Invalid email or password', code: AuthErrorCode.INVALID_CREDENTIALS.value });
        }
        // An account imported from another platform still carries that platform's hash. It just
        // verified, so replace it with ours now; a failed upgrade must not fail the sign-in.
        if (this.auth.needsRehash(user.password || '')) {
          const upgraded = await this.auth.hashPassword(String(password));
          await this.db.update(SystemConstants.TABLE.USERS, { id: user.id }, { password: upgraded, updatedAt: new Date() }).catch(() => {});
        }

        const requiresEmailVerification = await this.requiresEmailVerification(user.id);
        if (requiresEmailVerification) {
          await this.recordLoginFailure(throttleKey, throttleSettings, addressKey);
          return res.status(403).json({
            error: 'Email not verified', code: AuthErrorCode.EMAIL_NOT_VERIFIED.value,
            requiresEmailVerification: true,
            message: 'Please verify your email before signing in.'
          });
        }

        const forceReset = await this.getForcePasswordReset(user.id);
        if (forceReset) {
          await this.recordLoginFailure(throttleKey, throttleSettings, addressKey);
          return res.status(403).json({
            error: 'Password reset required before login.', code: AuthErrorCode.PASSWORD_RESET_REQUIRED.value,
            requiresPasswordReset: true
          });
        }

        const twoFactorMeta = await this.readMetaRow(`user:${user.id}:2fa_enabled`);

        if (twoFactorMeta?.value === 'true') {
          const hasTotpToken = !!String(totpToken || '').trim();
          const hasRecoveryCode = !!String(recoveryCode || '').trim();

          if (!hasTotpToken && !hasRecoveryCode) {
            return res.status(200).json({
              requiresTwoFactor: true,
              message: 'Please provide your 2FA token or recovery code'
            });
          }

          let twoFactorVerified = false;
          let twoFactorMethod: TwoFactorMethod | null = null;

          if (hasTotpToken) {
            const secretRow = await this.readMetaRow(`user:${user.id}:totp_secret`);

            if (secretRow?.value && this.verifyTOTP(SecretService.decrypt(secretRow.value), String(totpToken).trim())) {
              twoFactorVerified = true;
              twoFactorMethod = TwoFactorMethod.TOTP;
            }
          }

          if (!twoFactorVerified && hasRecoveryCode) {
            const consumed = await this.consumeRecoveryCode(user.id, String(recoveryCode || '').trim());
            if (consumed) {
              twoFactorVerified = true;
              twoFactorMethod = TwoFactorMethod.RECOVERY;
            }
          }

          if (!twoFactorVerified) {
            await this.recordLoginFailure(throttleKey, throttleSettings, addressKey);
            await this.manager.writeLog(
              'WARN',
              `Failed 2FA attempt for ${user.email}`,
              'system',
              { event: 'auth.twoFactor.failed', email: user.email, userId: user.id, ip: NetworkAddressUtils.resolveClientIp(req) }
            ).catch(() => {});
            return res.status(401).json({ error: 'Invalid 2FA token or recovery code', code: AuthErrorCode.INVALID_TWO_FACTOR.value });
          }

          await this.manager.writeLog(
            'INFO',
            `Successful 2FA challenge (${twoFactorMethod}) for ${user.email}`,
            'system',
            { event: 'auth.twoFactor.success', userId: user.id, email: user.email, ip: NetworkAddressUtils.resolveClientIp(req), method: twoFactorMethod }
          ).catch(() => {});
        }

        await this.clearLoginThrottleState(throttleKey);
        // Asked before the session is issued, or this sign-in would count as its own history.
        const knownSource = await this.isKnownSignInSource(req, user.id);
        // A workspace its sign-up still owes it (creation failed at verification) is made now, BEFORE the
        // session, so the session already carries the account's administration of it.
        await this.pendingWorkspaces?.settle(String(user.id), String(user.email), this.getRequestHostAndProto(req));
        const loginResult = await this.issueLoginSession(req, res, user);

        await this.manager.writeLog(
          'INFO',
          `Successful login for ${user.email}`,
          'system',
          {
            event: 'auth.login.success',
            userId: user.id,
            email: user.email,
            ip: NetworkAddressUtils.resolveClientIp(req),
            userAgent: req.headers['user-agent'],
            jti: loginResult.user.jti,
            twoFactorUsed: !!(totpToken || recoveryCode)
          }
        ).catch(() => {});

        if (!knownSource) {
          await this.sendSecurityNotification({
            userId: user.id,
            to: user.email,
            event: SecurityNotificationEvent.NEW_LOGIN,
            facts: {
              ipAddress: String(NetworkAddressUtils.resolveClientIp(req) || ''),
              userAgent: String(req.headers['user-agent'] || ''),
            },
          });
        }

        return res.json({
          token: loginResult.token,
          user: loginResult.user,
          // Which tenants this account may enter. Empty on a single-tenant deployment. More than
          // one means the client must ask which — the token carries no tenant until it does.
          availableTenants: loginResult.availableTenants ?? []
        });
      }

      await this.recordLoginFailure(throttleKey, throttleSettings, addressKey);
      await this.manager.writeLog(
        'WARN',
        `Failed login attempt for non-existent user: ${email}`,
        'system',
        { event: 'auth.login.unknownUser', email, ip: NetworkAddressUtils.resolveClientIp(req) }
      ).catch(() => {});
      return res.status(401).json({ error: 'Invalid email or password', code: AuthErrorCode.INVALID_CREDENTIALS.value });
    } catch (err: any) {
      if (err instanceof WorkspaceAccessDeniedError) {
        return res.status(403).json({ error: WorkspaceAccessDeniedError.CODE, message: err.message });
      }
      this.logger.error(`[AuthController] Login exception for ${email}: ${err}`);
      return res.status(500).json({ error: 'Internal server error during login', code: AuthErrorCode.SERVER_ERROR.value });
    }
  }

  /** An unreadable history answers "new": the notice is sent rather than lost, and sign-in goes on. */
  private async isKnownSignInSource(req: Request, userId: number): Promise<boolean> {
    try {
      const sessions = await this.db.find(SystemConstants.TABLE.SESSIONS, {
        where: { userId }, orderBy: { createdAt: 'desc' }, limit: 500,
      });
      const passwordChange = await this.readMetaRow(this.getPasswordChangedAtKey(userId));
      return KnownSignInSource.includes(sessions, req.headers['user-agent'], NetworkAddressUtils.resolveClientIp(req), passwordChange?.value);
    } catch (error) {
      this.logger.warn(`[AuthController] Sign-in history read failed: ${error}`);
      return false;
    }
  }
}
