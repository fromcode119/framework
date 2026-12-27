import { Request } from 'express';
import { AuthManager } from '@fromcode119/auth';
import { ApplicationUrlUtils, BaseController, SiteIdentitySettings, CookieConstants, FrameworkEmailSenderService, Logger, PluginManager, RequestContextUtils, RequestSurfaceUtils, SystemConstants, SystemSettingRegistry, AccountSecurityRows } from '@fromcode119/core';
import { FrameworkEmailSender } from '@fromcode119/core';
import { IDatabaseManager } from '@fromcode119/database';
import { UnnamedSiteName } from '@api/controllers/auth/unnamed-site-name';
import { ApiUrlUtils } from '@api/utils/url';
import { AuthUtils } from '@api/utils/auth';

export class AuthControllerSharedInfrastructure extends BaseController {
  protected db: IDatabaseManager;
  protected logger = new Logger({ namespace: 'auth-controller' });
  protected readonly defaultSessionDurationMinutes = 10080; // 7 days
  protected readonly minSessionDurationMinutes = 15;
  protected readonly maxSessionDurationMinutes = 43200; // 30 days
  protected readonly maxAppSessionDurationMinutes = 525600; // a year
  protected readonly defaultPasswordResetExpiryMinutes = 30;
  protected readonly defaultEmailChangeExpiryMinutes = 60;

  constructor(protected readonly manager: PluginManager, protected readonly auth: AuthManager) {
    super();
    this.db = manager.db;
  }

  protected readRoles(user: any): string[] {
    return AuthUtils.parseRoles(user?.roles);
  }

  /**
   * Effective roles = the legacy `users.roles` column UNION the assignable `_system_users_roles`
   * junction roles (managed by the admin Roles UI and by plugins). Without this union, role
   * assignments made through the junction table would never reach auth/runtime — the role would be
   * cosmetic. Reads go through the raw DB manager, so the junction row is snake_case (`role_slug`),
   * the framework-internal convention for raw-manager access.
   */
  protected async resolveEffectiveRoles(user: any): Promise<string[]> {
    const base = AuthUtils.parseRoles(user?.roles);
    const userId = this.parseUserId(user?.id ?? user?.userId);
    if (!userId) return base;
    const rows = await this.db
      .find(SystemConstants.TABLE.USERS_ROLES, { where: { userId } })
      .catch(() => [] as any[]);
    const assigned = (Array.isArray(rows) ? rows : [])
      .map((row: any) => String(row?.role_slug ?? '').trim())
      .filter(Boolean);
    return Array.from(new Set([...base, ...assigned]));
  }

  protected parseUserId(raw: any): number {
    return AuthUtils.parseUserId(raw);
  }

  protected normalizeEmail(email: any): string {
    return AuthUtils.normalizeEmail(email);
  }

  protected readUserFirstName(user: any): string {
    return String(user?.firstName || user?.first_name || '').trim();
  }

  protected readUserLastName(user: any): string {
    return String(user?.lastName || user?.last_name || '').trim();
  }

  protected isValidEmail(email: string): boolean {
    return AuthUtils.isValidEmail(email);
  }

  protected hashToken(token: string): string {
    return AuthUtils.hashToken(token);
  }

  protected hashRecoveryCode(code: string): string {
    return AuthUtils.hashRecoveryCode(code);
  }

  /**
   * Auth rows in `_system_meta` — login throttles, 2FA flags and TOTP secrets, verification and reset
   * tokens — belong to the PLATFORM, like the users they key on: login runs before any site is bound,
   * and a user is one account across every site. Since `_system_meta` became per-site they were
   * being written as untenanted rows (refused: "new row violates row-level security policy" on every
   * login) and read without the platform marker (invisible: a 2FA flag nobody could see). Every read
   * and write here now runs as the platform. A row written earlier from inside a site session sits in
   * that site's partition; the read falls back to the request's own scope so it is still honoured.
   */
  /**
   * A setting's stored row, from the scope that owns it.
   *
   * A SITE-scoped setting (or an inherited one a site may override) is read from the site bound to
   * this request first, and falls back to the platform's row. The platform row used to win outright,
   * so a site could not decide for itself: the platform's `frontend_auth_enabled = false` switched
   * off password reset on a storefront whose own setting was `true`, and auth emails were signed with
   * the platform's name instead of the site's. Platform-owned and undeclared keys read as before. What
   * says WHO the site is never falls back: see {@link SiteIdentitySettings}.
   */
  protected async readMetaRow(key: string): Promise<any | null> {
    if (AccountSecurityRows.owns(key)) return AccountSecurityRows.read(this.db, key);
    if (RequestContextUtils.getTenantId() && AuthControllerSharedInfrastructure.isSiteOwned(key)) {
      const site = await this.db.findOne(SystemConstants.TABLE.META, { key });
      if (site || SiteIdentitySettings.owns(key)) return site ?? null;
    }
    // The platform marker sees every site's row too, so take the platform's own (`tenant_id IS NULL`).
    const rows = await this.db.withPlatformAdmin(() => this.db.find(SystemConstants.TABLE.META, { where: { key } }));
    const platform = (Array.isArray(rows) ? rows : []).find((row: any) => (row?.tenant_id ?? null) === null);
    if (platform) return platform;
    return this.db.findOne(SystemConstants.TABLE.META, { key });
  }

  /**
   * A setting as the OWNER of a host sees it, whatever site the browser last worked in: the sign-in of a
   * console names whose console it is. `inherits` false: a site with no row of its own answers ''.
   */
  protected async readOwnerMetaValue(key: string, ownerTenantId: string | null, inherits = true): Promise<string> {
    const rowOf = async (siteId: string | null) => (await this.db.find(SystemConstants.TABLE.META, { where: { key } }) as any[]).find((row) => (row?.tenant_id ?? null) === siteId);
    // Bound to the owner: only a connection bound to a site sees that site's rows.
    const own = ownerTenantId ? await this.db.withTenant(ownerTenantId, () => rowOf(ownerTenantId)) : undefined;
    if (ownerTenantId && !own && !inherits) return '';
    const row = own ?? await this.db.withPlatformAdmin(() => rowOf(null));
    return String(row?.value ?? '').trim();
  }

  /** Declared SITE-scoped, or a platform setting a site may override. */
  private static isSiteOwned(key: string): boolean {
    return SystemSettingRegistry.isDeclaredSiteScoped(key) || SystemSettingRegistry.inheritedKeys().includes(key);
  }

  protected async getMetaValue(key: string): Promise<string | null> {
    const row = await this.readMetaRow(key);
    if (!row) return null;
    return String(row.value || '');
  }

  protected async upsertMeta(key: string, value: string) {
    await this.db.withPlatformAdmin(async () => {
      const existing = await this.db.findOne(SystemConstants.TABLE.META, { key });
      if (existing) {
        await this.db.update(SystemConstants.TABLE.META, { key }, { value });
        return;
      }
      await this.db.insert(SystemConstants.TABLE.META, { key, value });
    });
  }

  protected async deleteMeta(key: string) {
    await this.db.withPlatformAdmin(() => this.db.delete(SystemConstants.TABLE.META, { key }));
    await this.db.delete(SystemConstants.TABLE.META, { key });
  }

  protected getRequestHostAndProto(req: Request): { host: string; proto: string } {
    return ApiUrlUtils.getRequestHostAndProto(req);
  }

  protected getRequestOriginBaseUrl(req: Request): string {
    return ApiUrlUtils.getRequestOrigin(req);
  }

  protected isAdminRequestContext(req: Request): boolean {
    return RequestSurfaceUtils.isAdminRequestContext(req);
  }

  /** An app the site serves, by the client it says it is; the console never is one, whatever a request says. */
  protected isAppRequest(req: Request): boolean {
    const client = String(req.headers?.[RequestSurfaceUtils.CLIENT_HEADER.toLowerCase()] ?? '').trim().toLowerCase();
    return client === RequestSurfaceUtils.CLIENTS.APP && !this.isAdminRequestContext(req);
  }

  protected getSessionCookieName(req: Request): string {
    return this.isAdminRequestContext(req)
      ? CookieConstants.AUTH_TOKEN
      : CookieConstants.CLIENT_AUTH_TOKEN;
  }

  protected async resolveFrameworkAppName(): Promise<string> {
    const platformName = String((await this.getMetaValue(SystemConstants.META_KEY.PLATFORM_NAME)) || '').trim();
    if (platformName) {
      return platformName;
    }

    const siteName = String((await this.getMetaValue(SystemConstants.META_KEY.SITE_NAME)) || '').trim();
    if (siteName) {
      return siteName;
    }

    const boundName = await UnnamedSiteName.resolve(this.db);
    if (boundName) {
      return boundName;
    }

    const envAppName = String(process.env.APP_NAME || '').trim();
    if (envAppName) {
      return envAppName;
    }

    return 'Platform';
  }

  /**
   * The configured sender, or an unconfigured one. See {@link FrameworkEmailSenderService}: this used
   * to build `no-reply@<platform domain>` in code — an address no admin control produced, which also
   * outranked an explicitly set `EMAIL_FROM`. Callers check `isConfigured` and decline to send rather
   * than address a message from somewhere nobody chose.
   */
  protected async resolveFrameworkSender(): Promise<FrameworkEmailSender> {
    return FrameworkEmailSenderService.resolve(
      this.manager.integrations,
      await this.resolveFrameworkAppName(),
    );
  }

  protected async resolveFrameworkPlatformDomain(): Promise<string> {
    const configuredPlatformDomain = String((await this.getMetaValue(SystemConstants.META_KEY.PLATFORM_DOMAIN)) || '').trim().toLowerCase();
    if (configuredPlatformDomain) {
      return configuredPlatformDomain;
    }

    const derivedDomain = ApplicationUrlUtils.derivePlatformDomain(
      await this.getMetaValue(SystemConstants.META_KEY.SITE_URL),
      await this.getMetaValue(SystemConstants.META_KEY.FRONTEND_URL),
      await this.getMetaValue(SystemConstants.META_KEY.ADMIN_URL),
      ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.FRONTEND_APP),
      ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.ADMIN_APP),
      ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.API_APP),
    );
    if (derivedDomain) {
      return derivedDomain;
    }

    return '';
  }
}
