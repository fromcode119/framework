import { AuthControllerLoginThrottle } from '@api/controllers/auth/auth-controller-login-throttle';
import { AppearanceManager, AppPathConstants, Logger, SystemConstants, TenantKind, TenantKindPresets, TenantRecord, WorkspaceSale, CustomerConsole, TenantResolverService } from '@fromcode119/core';
import { IAppearanceBrand } from '@fromcode119/core';
import { TenantSignupWorkspace } from '@api/services/tenants/tenant-signup-workspace';

/** What the bound scope's console looks like — readable by every member who may enter it. */
export class AuthControllerBoundScopeLook extends AuthControllerLoginThrottle {
  /** The bound scope's appearance, shadows and menu shape; all '' when no scope is bound (the platform's console). */
  protected async boundLook(tenant?: { id: string; kind: string; appearance: string }): Promise<{ appearance: string; shadows: string; navColumn: string }> {
    if (!tenant) return { appearance: '', shadows: '', navColumn: '' };
    return {
      appearance: await this.boundAppearance(tenant),
      shadows: await this.boundShadows(tenant),
      navColumn: await this.boundNavColumn(tenant),
    };
  }

  /**
   * The console the bound scope wears, for EVERY member who may enter it.
   *
   * A site's appearance is its own `admin_appearance` setting, and the only other place the admin could
   * read it is `/system/admin/settings`, which needs `system:manage`. A member holding a narrower role
   * (one plugin's screens, say) was refused that read and got the default console instead of the site's
   * own. Answered here from the site's own row only, the same read the Sites page makes, so a site with
   * none says '' (the built-in console) and never the platform's choice. A workspace's is its kind lock.
   */
  protected async boundAppearance(tenant: { id: string; kind: string; appearance: string }): Promise<string> {
    if (TenantKind.parse(tenant.kind)?.isWorkspace) return tenant.appearance;
    const row = await this.db.withTenant(tenant.id, () => this.db
      .findOne(SystemConstants.TABLE.META, { key: SystemConstants.META_KEY.ADMIN_APPEARANCE })
      .catch(() => null));
    return String((row as any)?.value ?? '').trim();
  }

  /**
   * What a site's CUSTOMERS' console wears: never the site's own console choice when the site says what
   * it sells. Signed in, it is the look of the tenant the session opened: a workspace's kind lock, or a
   * sold site's own `admin_appearance` (the preset's appearance, set when it was created). Before sign-in
   * it is the appearance of the preset the site's sign-up creates.
   *
   * It used to be the site's `admin_appearance`, so an operator who switched their OWN console to the
   * built-in one took the product's console away from every customer at the same moment. That setting
   * still answers for a site whose sign-up creates no workspace: nothing else there names a look.
   */
  protected async customerConsoleAppearance(site: TenantRecord, session: TenantRecord | null): Promise<string> {
    // Decided by the sale, not the kind: the session may be on the site itself (its own staff), which sold nothing to itself.
    if (session && await WorkspaceSale.soldBy(this.db, session.id, await CustomerConsole.sellersOf(TenantResolverService.shared(this.db), site))) return this.boundAppearance({ id: session.id, kind: String(session.kind.value), appearance: session.appearance });
    const { preset } = await TenantSignupWorkspace.read(this.db, site.id);
    const sold = preset ? TenantKindPresets.find(TenantKindPresets.fromAppearances(this.installedAppearances()), preset) : undefined;
    return sold?.appearance ?? this.boundAppearance({ id: site.id, kind: String(site.kind.value), appearance: site.appearance });
  }

  private installedAppearances() {
    return new AppearanceManager(new Logger({ namespace: 'appearance' })).list();
  }

  /**
   * The bound site's own `admin_shadows` setting, for the same reason as its appearance: the console
   * a member wears is drawn flat or elevated by the site, and the settings route that also carries it
   * needs `system:manage`. '' when the site has none (elevated) and for a workspace, which has no such
   * setting of its own.
   */
  protected async boundShadows(tenant: { id: string; kind: string }): Promise<string> {
    if (TenantKind.parse(tenant.kind)?.isWorkspace) return '';
    const row = await this.db.withTenant(tenant.id, () => this.db
      .findOne(SystemConstants.TABLE.META, { key: SystemConstants.META_KEY.ADMIN_SHADOWS })
      .catch(() => null));
    return String((row as any)?.value ?? '').trim();
  }

  /**
   * The bound site's own `admin_nav_column` setting — whether a section's pages stand in a second
   * column beside the menu or under their line in the one menu.
   *
   * Read here for the same reason as the two above: it decides how much width every screen of that
   * site has, every member sees it, and the settings route that also carries it needs `system:manage`.
   * '' when the site has none (one menu) and for a workspace, which has no such setting of its own.
   */
  protected async boundNavColumn(tenant: { id: string; kind: string }): Promise<string> {
    if (TenantKind.parse(tenant.kind)?.isWorkspace) return '';
    const row = await this.db.withTenant(tenant.id, () => this.db
      .findOne(SystemConstants.TABLE.META, { key: SystemConstants.META_KEY.ADMIN_NAV_COLUMN })
      .catch(() => null));
    return String((row as any)?.value ?? '').trim();
  }

  /**
   * The name and icon of the appearance a site wears, for the console's page head. The admin draws
   * the tab title and icons on the server, before an appearance's code has loaded, so without this a
   * site's console painted under the platform's name and icon and swapped them a moment later.
   * `null` for the built-in console and for an appearance that is not installed: the platform's own
   * identity stays. An icon must be a plain file in the appearance's `ui/` folder — a path that
   * climbs out of it is not one.
   */
  protected boundBrand(appearance: string): IAppearanceBrand | null {
    const slug = String(appearance || '').trim();
    if (!slug) return null;
    const installed = this.installedAppearances()
      .find((item) => item.slug === slug && !item.builtIn);
    if (!installed) return null;
    const file = String(installed.icon || '').trim();
    const plain = /^[A-Za-z0-9._-]+$/.test(file) && !file.startsWith('.');
    return { name: installed.name, icon: plain ? AppPathConstants.ADMIN.APPEARANCES.UI_ASSET(slug, file) : '' };
  }
}
