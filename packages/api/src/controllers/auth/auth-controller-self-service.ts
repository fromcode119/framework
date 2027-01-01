import { InspectorAccess } from '@fromcode119/auth';
import { Response } from 'express';
import { LinkOnlyAccount, RequestContextUtils, TenantMode, TenantMembershipService } from '@fromcode119/core';
import { SystemConstants, PersonFieldService, PersonFieldValueError } from '@fromcode119/core';
import { AuthControllerSecurity } from '@api/controllers/auth/auth-controller-security';
import { SystemTwoFactorService } from '@api/controllers/system/system-2fa-service';
import { AuthProfileService } from '@api/services/auth-profile-service';
import { UserManagementService } from '@api/services/user-management-service';
import { PeopleSelfService } from '@api/services/people-self-service';
import { SiteOwnedWrites } from '@api/services/system/site-owned-writes';
import { CoercionUtils } from '@fromcode119/core';
import { AdminConsoleLocale } from '@api/services/system/admin-console-locale';
import { ConsoleLocaleMiddleware } from '@api/middlewares/console-locale-middleware';

export class AuthControllerSelfService extends AuthControllerSecurity {
  async getMyPerson(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    // A person belongs to a site. With no site to own one (the platform scope, or a database that keeps
    // sites apart before its first site) there is nothing to create: creating it anyway failed every
    // console load there with a row-level-security error.
    const service = new PeopleSelfService(this.db);
    const person = SiteOwnedWrites.possible(req) ? await service.resolveSelf(req.user) : await service.findSelf(req.user);
    // The language the console speaks to this person: their own choice, else the site's default.
    return res.json({ person, consoleLocale: await AdminConsoleLocale.resolve(this.manager, req) });
  }

  async updateMyPerson(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    if (!SiteOwnedWrites.possible(req)) {
      return res.status(409).json({ error: SiteOwnedWrites.REQUIRED, message: 'Your own details, your console language among them, are kept per site. Choose a site first.' });
    }
    const service = new PeopleSelfService(this.db);
    const self = await service.resolveSelf(req.user);
    const person = await service.updateSelf(self, req.body || {});
    // Their console language may just have changed: the next request must not answer in the old one.
    ConsoleLocaleMiddleware.forget(String(RequestContextUtils.getTenantId() ?? ''), req.user?.id);
    return res.json({ person });
  }

  /**
   * The fields the site opened to the person (`selfEditable`) with their own values — what an app or the
   * account page draws as inputs. Fields kept for the operator alone are neither listed nor writable here.
   */
  async getMyPersonFields(req: any, res: Response) {
    if (!this.parseUserId(req.user?.id)) return res.status(401).json({ error: 'Unauthorized' });
    const fields = new PersonFieldService(this.db as any);
    const open = (await fields.list()).filter((field) => field.selfEditable);
    const person = SiteOwnedWrites.possible(req) ? await new PeopleSelfService(this.db).findSelf(req.user) : null;
    const values = person ? await fields.values(Number(person.id)) : {};
    return res.json({ fields: open, values: Object.fromEntries(open.filter((field) => field.key in values).map((field) => [field.key, values[field.key]])) });
  }

  async updateMyPersonFields(req: any, res: Response) {
    if (!this.parseUserId(req.user?.id)) return res.status(401).json({ error: 'Unauthorized' });
    if (!SiteOwnedWrites.possible(req)) return res.status(409).json({ error: SiteOwnedWrites.REQUIRED });
    const self = await new PeopleSelfService(this.db).resolveSelf(req.user);
    try {
      const fields = new PersonFieldService(this.db as any);
      const values = await fields.setValues(Number(self.id), req.body?.values || {}, { selfOnly: true });
      // Only what the person may see: fields kept for the operator stay out of the answer too.
      const open = new Set((await fields.list()).filter((field) => field.selfEditable).map((field) => field.key));
      return res.json({ values: Object.fromEntries(Object.entries(values).filter(([key]) => open.has(key))) });
    } catch (error: any) {
      if (error instanceof PersonFieldValueError) return res.status(400).json({ error: 'invalidField', field: error.field, reason: error.reason });
      throw error;
    }
  }

  async getMySecurityState(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: userId });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const status = await this.getUserAccountStatus(userId);
    const forcePasswordReset = await this.getForcePasswordReset(userId);
    const emailVerified = await this.isEmailVerified(userId);
    const policy = await this.getPasswordPolicySettings();
    const changedAt = await this.getMetaValue(this.getPasswordChangedAtKey(userId));
    const profile = await this.readProfile(userId);
    const twoFactor = await this.getTwoFactorService().getStatusForUser(userId);
    // Scoped to the site this request is acting in — the same narrowing login and site-switching apply.
    //
    // The admin REPLACES its stored user with this response on every load, and the navigation is built
    // from `roles`/`permissions`. Answering with the account's global pair therefore emptied the whole
    // sidebar for a site administrator on the first reload after signing in: the server was granting it
    // every screen (the guards narrow per request), while the client was told it was a plain customer
    // and rendered no Pages, no Media, nothing.
    const scoped = await this.scopeSessionToTenant(String(userId), String(req?.tenantId || '') || undefined, {
      roles: await this.resolveEffectiveRoles({ ...user, id: userId }),
      permissions: await this.auth.getUserPermissions(userId).catch(() => [] as string[]),
    });

    return res.json({
      user: InspectorAccess.presentToAdmin({
        id: userId,
        email: this.normalizeEmail(user.email),
        username: user.username ?? null,
        firstName: this.readUserFirstName(user),
        lastName: this.readUserLastName(user),
        roles: scoped.roles,
        // Must mirror the LOGIN payload: the admin client stores this response in the AUTH_USER cookie,
        // so omitting permissions here silently stripped them on every security refresh and broke
        // permission-scoped nav (`requiredCapabilities`) until the next full login.
        permissions: scoped.permissions,
        // Same rule, same reason, for the two tenancy flags: the admin hides platform controls
        // (install, delete, activate) from `platformAdmin`/`multiTenant`. Present at login and absent
        // here would show them on sign-in and hide them after the first reload — or the reverse.
        // This is the override that actually serves /auth/security; the base class's method is
        // shadowed, so the flags have to live HERE or nothing reads them.
        platformAdmin: TenantMode.isEnabled()
          ? await new TenantMembershipService(this.db).isPlatformAdminAccount(String(userId))
          : scoped.roles.includes('admin'),
        // Mirrors the login payload: the admin's door admits a site administrator whose global role is
        // not `admin`. Absent here and present at login would let them in once and lock them out on the
        // next refresh.
        siteAdmin: TenantMode.isEnabled()
          ? await new TenantMembershipService(this.db).administersAnyTenant(String(userId))
          : scoped.roles.includes('admin'),
        multiTenant: TenantMode.isEnabled(),
      }),
      profile,
      account: {
        status,
        forcePasswordReset,
        emailVerified,
        passwordChangedAt: changedAt || null,
        // False only for an account opened by an emailed link whose owner has not chosen a password yet.
        hasPassword: !(await LinkOnlyAccount.is(this.db, user)),
      },
      twoFactor,
      passwordPolicy: {
        minLength: policy.minLength,
        requireUppercase: policy.requireUppercase,
        requireLowercase: policy.requireLowercase,
        requireNumber: policy.requireNumber,
        requireSymbol: policy.requireSymbol,
      },
    });
  }

  async updateMyProfile(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: userId });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const profile = this.sanitizeProfilePayload(req.body || {});
    const userNameFields = AuthProfileService.extractUserNameFields(profile);
    const profileMeta = AuthProfileService.stripUserNameFields(profile);
    await this.db.update(SystemConstants.TABLE.USERS, { id: userId }, {
      firstName: userNameFields.firstName || null,
      lastName: userNameFields.lastName || null,
      updatedAt: new Date(),
    });
    await this.upsertMeta(this.getProfileKey(userId), JSON.stringify(profileMeta));

    return res.json({
      success: true,
      user: {
        id: userId,
        email: this.normalizeEmail(user.email),
        firstName: userNameFields.firstName,
        lastName: userNameFields.lastName,
        roles: this.readRoles(user),
      },
      profile,
    });
  }

  async getMyTwoFactorStatus(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    return res.json(await this.getTwoFactorService().getStatusForUser(userId));
  }

  async setupMyTwoFactor(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      return res.json(await this.getTwoFactorService().setupForUser(userId));
    } catch (error: any) {
      return res.status(this.resolveTwoFactorStatus(error)).json({ error: error?.message || 'Failed to start 2FA setup' });
    }
  }

  async verifyMyTwoFactor(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const token = CoercionUtils.toString(req.body?.token);
    if (!token) return res.status(400).json({ error: 'Token is required' });
    try {
      return res.json(await this.getTwoFactorService().verifyForUser(userId, token));
    } catch (error: any) {
      return res.status(this.resolveTwoFactorStatus(error)).json({ error: error?.message || 'Failed to verify 2FA' });
    }
  }

  async regenerateMyRecoveryCodes(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      return res.json(await this.getTwoFactorService().regenerateRecoveryCodesForUser(userId));
    } catch (error: any) {
      return res.status(this.resolveTwoFactorStatus(error)).json({ error: error?.message || 'Failed to regenerate recovery codes' });
    }
  }

  async disableMyTwoFactor(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      // Turning 2FA OFF must prove possession: a current authenticator code or an unused
      // recovery code. A bare session is not enough — that let anyone with the unlocked
      // device silently strip the second factor.
      await this.getTwoFactorService().assertActiveToken(userId, CoercionUtils.toString(req.body?.token));
      return res.json(await this.getTwoFactorService().disableForUser(userId));
    } catch (error: any) {
      return res.status(this.resolveTwoFactorStatus(error)).json({ error: error?.message || 'Failed to disable 2FA' });
    }
  }

  protected getProfileKey(userId: number): string {
    return `user:${userId}:profile`;
  }

  protected async readProfile(userId: number): Promise<Record<string, string>> {
    const row = await this.readMetaRow(this.getProfileKey(userId));
    return AuthProfileService.parseStoredProfile(row?.value);
  }

  protected sanitizeProfilePayload(payload: Record<string, any>): Record<string, string> {
    return AuthProfileService.sanitizeProfilePayload(payload);
  }

  protected getTwoFactorService(): SystemTwoFactorService {
    return new SystemTwoFactorService(
      this.db,
      () => this.manager.email,
      new UserManagementService(this.db, this.auth, this.manager),
      this.manager.integrations,
    );
  }

  protected resolveTwoFactorStatus(error: any): number {
    const message = String(error?.message || '').trim().toLowerCase();
    if (message.includes('user not found')) {
      return 404;
    }
    if (message.includes('invalid') || message.includes('not initiated') || message.includes('must be enabled')) {
      return 400;
    }
    return 500;
  }
}
