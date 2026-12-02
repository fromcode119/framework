import { Request, Response } from 'express';
import { RequestParamUtils } from '@api/utils/request-param-utils';
import { SystemControllerRuntime } from '@api/controllers/system/system-controller-runtime';
import { SystemPlatformSeatController } from '@api/controllers/system/system-platform-seat-controller';
import { CoercionUtils, PlatformOwnershipService, RequestContextUtils, TenantMembershipService } from '@fromcode119/core';
import { TenantUserScope } from '@api/services/request/tenant-user-scope';
import { AccountEmailConfirmation } from '@api/services/account-email-confirmation';
import { RoleGrantError } from '@api/services/role-grant-error';
import { RoleScopeError } from '@api/services/role-scope-error';
import { PlatformAccessResolver } from '@api/services/request/platform-access-resolver';
import type { IRoleEditor } from '@api/services/interfaces/role-editor.interface';

export class SystemUserController {
  readonly seats: SystemPlatformSeatController;

  constructor(private readonly runtime: SystemControllerRuntime) { this.seats = new SystemPlatformSeatController(runtime); }

  /** The accounts this request may see and act on — its site's members. See {@link TenantUserScope}. */
  private scope(req: Request): Promise<TenantUserScope> {
    return TenantUserScope.of(req, this.runtime.db);
  }

  /**
   * Refuses an account outside the caller's site — as NOT FOUND, not as forbidden: "you may not touch
   * user 41" still confirms that user 41 exists, which is the fact being protected.
   */
  private async denyOutsideScope(req: Request, res: Response, userId: number): Promise<boolean> {
    if ((await this.scope(req)).allows(userId)) return false;
    res.status(404).json({ error: 'User not found' });
    return true;
  }

  /** The owner's account is changed by the owner alone, whatever the caller may do to other accounts. */
  private async denyOwner(req: Request, res: Response, userId: number): Promise<boolean> {
    if (!(await this.scope(req)).isOwnerOfSomeoneElse(userId)) return false;
    res.status(403).json({ error: 'owner_account', message: 'Only the platform owner can change the owner account.' });
    return true;
  }

  /** Who is editing roles — only a platform admin defines the PLATFORM's roles (RoleManagementService). */
  private async roleEditor(req: Request): Promise<IRoleEditor> {
    return { platformAdmin: await new PlatformAccessResolver(this.runtime.db).isPlatformAdmin(req) };
  }

  async getRoles(req: Request, res: Response) {
    try {
      res.json(await this.runtime.users.getRoles(await this.roleEditor(req)));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async saveRole(req: Request, res: Response) {
    try {
      const callerRoles: string[] = Array.isArray((req as any).user?.roles) ? (req as any).user.roles : [];
      await this.runtime.users.saveRole(CoercionUtils.toString(req.params.slug || req.body?.slug), req.body, callerRoles, await this.roleEditor(req));
      res.json({ success: true });
    } catch (error: any) {
      if (error instanceof RoleGrantError) {
        return res.status(403).json({ error: error.message, permissions: error.permissions });
      }
      if (error instanceof RoleScopeError) return res.status(error.statusCode).json({ error: error.message });
      res.status(500).json({ error: error.message });
    }
  }

  async getRole(req: Request, res: Response) {
    try {
      const role = await this.runtime.users.getRole(CoercionUtils.toString(req.params.slug), await this.roleEditor(req));
      if (!role) {
        return res.status(404).json({ error: 'Role not found' });
      }
      res.json(role);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async deleteRole(req: Request, res: Response) {
    try {
      const deleted = await this.runtime.users.deleteRole(CoercionUtils.toString(req.params.slug), await this.roleEditor(req));
      if (!deleted) return res.status(404).json({ error: 'Role not found' });
      res.json({ success: true });
    } catch (error: any) {
      if (error instanceof RoleScopeError) return res.status(error.statusCode).json({ error: error.message });
      res.status(500).json({ error: error.message });
    }
  }

  async getPermissions(req: Request, res: Response) {
    try {
      res.json(await this.runtime.users.getPermissions());
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async getUsers(req: Request, res: Response) {
    try {
      res.json({ docs: await this.runtime.users.getUsers((await this.scope(req)).ids) });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async saveUser(req: Request, res: Response) {
    try {
      const id = req.params.id ? CoercionUtils.toRelationId(req.params?.id) : null;
      // Creating is unrestricted (the account does not exist yet, so there is nothing to protect);
      // EDITING an existing one is not.
      if (id !== null && (await this.denyOutsideScope(req, res, id) || await this.denyOwner(req, res, id))) return;
      const identity = id === null || (await this.scope(req)).mayEditIdentity(id);
      if (!identity && await this.refuseIdentityChange(req, res, id as number)) return;
      const saved = await this.runtime.users.saveUser(id, req.body, { identity });
      if (id === null) await this.attachToCurrentSite(saved, req.body?.roles);
      res.json({ success: true, id: saved });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  /** The account fields that are the same account on every site it belongs to. */
  private static readonly IDENTITY_FIELDS = ['email', 'username', 'firstName', 'lastName'] as const;

  /**
   * Refuses a save that would change a SHARED account's identity from inside a site (see
   * `TenantUserScope.mayEditIdentity`). A save that resends the stored values unchanged — which the
   * admin form does on every roles or status change — goes through; only a real change is refused.
   */
  private async refuseIdentityChange(req: Request, res: Response, id: number): Promise<boolean> {
    const current: Record<string, unknown> = (await this.runtime.users.getUser(id)) ?? {};
    const body = req.body ?? {};
    const same = (field: string) => CoercionUtils.toString(body[field]).trim().toLowerCase()
      === CoercionUtils.toString(current[field]).trim().toLowerCase();
    const changed = Boolean(body.password)
      || SystemUserController.IDENTITY_FIELDS.some((field) => body[field] !== undefined && !same(field));
    if (!changed) return false;
    res.status(403).json({
      error: 'identity_managed_by_platform',
      message: 'This person\'s sign-in account is not managed by this site, so its email, name and password '
        + 'cannot be changed here. You can still change their roles and status on this site.',
    });
    return true;
  }

  /**
   * A new account created while a site is selected BELONGS to that site.
   *
   * A site's users ARE its members — that is what `TenantUserScope` filters by — so an account
   * created here without a membership was attached to nothing: it did not appear on the Users page
   * that had just created it, and a site administrator could neither see nor edit it, because the
   * scope it is judged by is exactly the membership it was never given. Only a platform admin, whose
   * scope is unrestricted, could see it at all, which is why creating a user LOOKED like it worked.
   *
   * With no site in scope there is nothing to attach to, and that is a real answer rather than a
   * missing one: an account created in the platform scope is a platform-level account.
   *
   * The roles are the ones the operator just chose. `grant` upserts, so this cannot duplicate a
   * membership, and it never widens one that already exists beyond what was asked for.
   */
  private async attachToCurrentSite(userId: unknown, roles: unknown): Promise<void> {
    const tenantId = String(RequestContextUtils.getTenantId() ?? '').trim();
    const id = CoercionUtils.toString(userId);
    if (!tenantId || !id) return;
    const granted = Array.isArray(roles) ? roles.map((role) => CoercionUtils.toString(role)).filter(Boolean) : [];
    await new TenantMembershipService(this.runtime.db as never).grant(id, tenantId, granted);
  }

  async getUser(req: Request, res: Response) {
    try {
      const id = RequestParamUtils.relationId(req, res, 'user');
      if (id === null) return;
      if (await this.denyOutsideScope(req, res, id)) return;
      const user = await this.runtime.users.getUser(id);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }
      // Tells the form to show the sign-in fields read-only, with the reason, instead of letting the
      // operator type a change the save will refuse.
      const scope = await this.scope(req);
      // Who holds which seat is told in platform scope only: a site's administrator has no business knowing.
      const platformSeat = scope.ids === null ? await this.seats.describe(req, id) : undefined;
      res.json({ ...user, identityLocked: !scope.mayEditIdentity(id), platformSeat });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  /**
   * Hands the platform owner seat to another account. The caller must BE the current owner — the
   * service re-checks that inside the transaction, so a stale session cannot transfer a seat it no
   * longer holds — and the previous owner stays on as an ordinary admin.
   */
  async transferOwnership(req: Request, res: Response) {
    try {
      const id = RequestParamUtils.relationId(req, res, 'user');
      if (id === null) return;

      const callerId = CoercionUtils.toRelationId((req as any).user?.id);
      if (callerId === null) {
        return res.status(401).json({ error: 'Authentication is required to transfer ownership' });
      }

      await new PlatformOwnershipService(this.runtime.db).transfer(callerId, id);
      res.json({ success: true, ownerId: id });
    } catch (error: any) {
      // Every refusal the service raises names its own status; anything without one is a genuine fault.
      res.status(CoercionUtils.toNumber(error?.statusCode) || 500).json({ error: error.message });
    }
  }

  /**
   * Marks the account's email as proved, for a person whose confirmation email never arrived. Only where
   * the caller may change the account's sign-in details: the email is one of them, and the account signs
   * in on every site it belongs to.
   */
  async confirmEmail(req: Request, res: Response) {
    try {
      const id = RequestParamUtils.relationId(req, res, 'user');
      if (id === null) return;
      if (await this.denyOutsideScope(req, res, id)) return;
      if (!(await this.scope(req)).mayEditIdentity(id)) {
        return res.status(403).json({ error: 'This account\'s sign-in details belong to another site.' });
      }
      await new AccountEmailConfirmation(this.runtime.db).confirm(id);
      res.json({ success: true, emailVerified: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async deleteUser(req: Request, res: Response) {
    try {
      const id = RequestParamUtils.relationId(req, res, 'user');
      if (id === null) return;
      if (await this.denyOutsideScope(req, res, id)) return;
      // Deleting from inside a site removes the person FROM THIS SITE when the account is not the site's
      // alone: the account itself is somebody else's too, and deleting it would delete it everywhere.
      const tenantId = String(RequestContextUtils.getTenantId() ?? '').trim();
      if (tenantId && !(await this.scope(req)).mayEditIdentity(id)) {
        await new TenantMembershipService(this.runtime.db as never).revoke(String(id), tenantId);
        return res.json({ success: true, removedFromSite: true });
      }
      const outcome = await this.runtime.users.deleteUser(id);
      res.json({ success: true, ...(outcome?.removedFromSite ? { removedFromSite: true } : {}) });
    } catch (error: any) {
      // A refusal names its own status (the owner seat cannot be deleted); anything else is a fault.
      res.status(CoercionUtils.toNumber(error?.statusCode) || 500).json({ error: error.message });
    }
  }

  async saveUserRoles(req: Request, res: Response) {
    try {
      const userId = CoercionUtils.toRelationId(req.body?.userId) ?? CoercionUtils.toRelationId(req.params?.id);
      if (userId === null) {
        return res.status(400).json({ error: 'Invalid user id' });
      }
      if (await this.denyOutsideScope(req, res, userId) || await this.denyOwner(req, res, userId)) return;
      const roles = Array.isArray(req.body?.roles) ? req.body.roles : [];
      await this.runtime.users.saveUserRoles(userId, roles);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  // A site's administrator manages second factors for the site's OWN members. Every one of these took any
  // account number on the platform, the same gap `denyOutsideScope` closes for the account itself.
  async getTwoFactorStatus(req: Request, res: Response) {
    if (await this.denyTwoFactorOutsideScope(req, res)) return;
    return this.runtime.twoFactor.getTwoFactorStatus(req, res);
  }

  async setup2FA(req: Request, res: Response) {
    if (await this.denyTwoFactorOutsideScope(req, res)) return;
    return this.runtime.twoFactor.setup2FA(req, res);
  }

  async verify2FA(req: Request, res: Response) {
    if (await this.denyTwoFactorOutsideScope(req, res)) return;
    return this.runtime.twoFactor.verify2FA(req, res);
  }

  async regenerateRecoveryCodes(req: Request, res: Response) {
    if (await this.denyTwoFactorOutsideScope(req, res)) return;
    return this.runtime.twoFactor.regenerateRecoveryCodes(req, res);
  }

  async disable2FA(req: Request, res: Response) {
    if (await this.denyTwoFactorOutsideScope(req, res)) return;
    return this.runtime.twoFactor.disable2FA(req, res);
  }

  private async denyTwoFactorOutsideScope(req: Request, res: Response): Promise<boolean> {
    const id = RequestParamUtils.relationId(req, res, 'user');
    if (id === null) return true;
    return this.denyOutsideScope(req, res, id);
  }
}
