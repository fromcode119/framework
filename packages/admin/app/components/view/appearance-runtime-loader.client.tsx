import { ReactElement, ReactNode } from 'react';
import { Platform, Reactor, prop, state, bound } from '@fromcode119/react-class-components';
import { AppEnv } from '@/lib/env';
import { AppearanceBundleLoaderService } from '@/app/services/appearance-bundle-loader-service';
import { InitializationStatusCache } from '@/app/services/initialization-status-cache';
import { ActiveAdminAppearanceService } from '@/lib/appearance/active-admin-appearance-service';
import { SurfaceElevationService } from '@/lib/theme/surface-elevation-service';
import { NavLayoutService } from '@/lib/theme/nav-layout-service';
import { AdminSystemSettingsClient } from '@/lib/settings/admin-system-settings-client';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminRouteUtils } from '@/lib/admin-route-utils';
import { AdminPathUtils } from '@/lib/admin-path';
import { BrandTokenStyleService } from '@/lib/theme/brand-token-style-service';
import { AdminClass } from '@/lib/admin-class';
import { HostInfoClient } from '@/lib/tenants/host-info-client';
import { TenantOption } from '@/lib/tenants/tenant-option';
import { WorkspaceAppearanceLock } from '@/lib/appearance/workspace-appearance-lock';
import { SessionAppearanceChoice } from '@/lib/appearance/session-appearance-choice';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { SystemConstants } from '@fromcode119/core/client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';

/**
 * Loads the active external appearance's runtime bundle BEFORE rendering the admin tree, so the
 * appearance is registered by the time AdminRuntimeProvider resolves activeAppearanceId.
 *
 * The AUTHORITATIVE source is the live `admin_appearance` system setting fetched here — the admin's
 * React `globalSettings`/SettingsContext is empty in this app, so it can't drive the shell. The
 * localStorage hint is only a first-paint bridge to avoid flashing the default while that fetch is in
 * flight; the fetched setting then reconciles the hint (fixing any stale value).
 *
 * `resolved` starts false on the SERVER and the FIRST client render alike, so SSR and hydration emit
 * the SAME neutral placeholder (otherwise the server-rendered subtree orphans as a stray full-height
 * div — the "whitespace below everything"). The gate is decided post-hydration in the effect.
 */
export class AppearanceRuntimeLoader extends Reactor {
  @prop declare children: ReactNode;
  @state private resolved = false;
  @state private loadFailed = false;
  private active = false;

  componentDidMount(): void {
    this.active = true;
    void this.resolveAppearance();
  }

  componentWillUnmount(): void {
    this.active = false;
  }

  @bound private reload(): void {
    window.location.reload();
  }

  private async resolveAppearance(): Promise<void> {

      // The auth routes (login / forgot / reset) on the SHARED admin host are appearance-agnostic:
      // `admin_appearance` comes from the auth-guarded `/system/admin/settings` (a 401 the browser logs
      // on the login screen), so there is nothing to resolve before anyone signs in. A WORKSPACE domain
      // is different — see the `isAuthRoute` early return below.
      const isAuthRoute = AdminRouteUtils.isUnauthenticatedAuthRoute(
        !Platform.isBrowser ? '' : AdminPathUtils.fromBrowserPath(window.location.pathname || ''),
      );

      // Everything below used to be asked one after another. These two need nothing from the rest, so
      // they start now and are read where they are needed; the status is the one the signed-in shell
      // asks next, kept by its own cache.
      const frontend = AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.FRONTEND).catch(() => null);
      if (!isAuthRoute) void InitializationStatusCache.get().catch(() => undefined);

      const deploymentDefault = String(AppEnv.ADMIN_APPEARANCE || '').trim();
      // The platform's pages are the built-in console's, whatever the site behind them wears: a custom
      // console draws its own menu, and has no place in it for them.
      const onPlatform = !isAuthRoute && AdminPathUtils.isPlatformPage();
      let desired = onPlatform ? 'default' : ActiveAdminAppearanceService.firstPaintHint();
      // Elevation is stamped from the first-paint hint straight away so the login screen (which never
      // fetches settings) still honours a flat deployment instead of flashing shadows.
      SurfaceElevationService.sync(null);
      // The menu's shape is stamped from the same first-paint hint, so a console configured with the
      // second column does not flash without it (and one without it does not flash with it).
      NavLayoutService.sync(null);
      // T6: a WORKSPACE domain is locked to its tenant's appearance — the kind decides, no setting
      // exists. Asked first and publicly, so the login on that domain already knows whose it is.
      const workspace = await HostInfoClient.workspace();
      if (workspace) {
        desired = workspace.appearance || 'default';
        WorkspaceAppearanceLock.lock(workspace.appearance, workspace.name);
      } else {
        WorkspaceAppearanceLock.clear();
      }
      if (!isAuthRoute && !workspace) {
        const available = await AdminApi.get(AdminConstants.ENDPOINTS.AUTH.TENANTS_AVAILABLE).catch(() => null);
        const site = AppearanceRuntimeLoader.boundSite(available);
        if (site) {
          // A SITE wears its own `admin_appearance` and `admin_shadows`. Both travel with the session's
          // scope answer, which every member of the site may read; `/system/admin/settings` needs
          // `system:manage`, so a member holding a narrower role was refused it (a 403 on every load)
          // and got the default console.
          SessionAppearanceChoice.clear();
          desired = onPlatform ? 'default' : String(available?.appearance ?? '').trim() || deploymentDefault;
          SurfaceElevationService.sync({
            [SystemConstants.META_KEY.ADMIN_APPEARANCE]: desired,
            ...(String(available?.shadows ?? '') ? { [SystemConstants.META_KEY.ADMIN_SHADOWS]: available.shadows } : {}),
          });
          NavLayoutService.sync({
            [SystemConstants.META_KEY.ADMIN_APPEARANCE]: desired,
            ...(String(available?.navColumn ?? '') ? { [SystemConstants.META_KEY.ADMIN_NAV_COLUMN]: available.navColumn } : {}),
          });
        } else {
          try {
            const settings = await AdminSystemSettingsClient.getAll();
            desired = String((settings as Record<string, unknown>)?.admin_appearance || '').trim() || deploymentDefault;
            SurfaceElevationService.sync(settings as Record<string, unknown>);
            NavLayoutService.sync(settings as Record<string, unknown>);
          } catch {
            /* settings fetch failed — fall back to the first-paint hint */
          }
          // On the shared admin host a PLATFORM admin opens a workspace tenant either as its
          // appearance or in the default console to configure it — a per-session choice made in the
          // site switcher and carried by the session, never by a setting.
          desired = AppearanceRuntimeLoader.workspaceSessionChoice(available, desired);
        }
        if (onPlatform) {
          desired = 'default';
          SessionAppearanceChoice.set(desired);
        }
      }
      try {
        BrandTokenStyleService.install((await frontend as Record<string, unknown> | null)?.cssVariables);
      } catch {
        /* The default token contract remains available when public theme metadata is unreachable. */
      }
      if (!this.active) return;
      // A WORKSPACE domain is the exception: its appearance comes from the PUBLIC `/auth/host` route,
      // and the bundle + stylesheet the admin serves for it need no session either — so its login can
      // wear the workspace's own appearance, which is much of the point of giving it its own domain.
      // (This blanked the login once: the surface allowlist mentioned no auth route, so
      // `AppearanceShellHost` passed `null` for the page. `AppearanceSurfacePolicy` now always allows
      // them.) The skip below stays for the SHARED admin host, where the appearance comes from the
      // auth-gated settings endpoint and there is nothing to resolve before anyone signs in.
      if (isAuthRoute && !workspace) {
        this.resolved = true;
        return;
      }
      // The hint is the site's own look for its next first paint; a platform page has nothing to say about it.
      if (!onPlatform) ActiveAdminAppearanceService.rememberHint(desired);
      // Load the appearance bundle (with retry). If a NON-default appearance can't load, fail CLOSED — a
      // contained "workspace unavailable" screen — rather than falling through to the full default admin,
      // which would silently defeat the appearance's surface containment.
      //
      // `.catch` is load-bearing, not defensive: `ensureLoaded` awaits `GlobalReadinessService.waitForReady()`
      // OUTSIDE its own try, and that REJECTS after ~5s. An unhandled rejection here leaves `resolved`
      // false for the life of the page — the shell then renders its neutral placeholder forever, which
      // is an empty full-height div, i.e. a white screen with nothing in the console to explain it.
      let loaded = true;
      if (AppearanceBundleLoaderService.needsLoad(desired)) {
        loaded = await AppearanceBundleLoaderService.ensureLoaded(desired).catch(() => false);
      }
      if (!this.active) return;
      // The LOGIN must render whatever happened to the appearance. Failing closed here would put a
      // "workspace unavailable" screen in front of the one page that can fix a broken session, and an
      // unstyled sign-in still signs you in.
      this.loadFailed = !isAuthRoute && desired !== 'default' && !loaded;
      this.resolved = true;
  }

  /** The bound scope when it is a SITE (not a workspace, not the platform), else null. */
  private static boundSite(available: any): TenantOption | null {
    if (!available || available.multiTenant !== true) return null;
    const current = TenantOption.fromList(available.tenants).find((tenant) => tenant.id === available.site);
    return current && !current.isWorkspace ? current : null;
  }

  private static workspaceSessionChoice(available: any, fallback: string): string {
    if (!available || available.multiTenant !== true) { SessionAppearanceChoice.clear(); return fallback; }
    const current = TenantOption.fromList(available.tenants).find((tenant) => tenant.id === available.site);
    if (!current) { SessionAppearanceChoice.clear(); return fallback; }
    const chosen = String(available.mode || '') === 'appearance' ? (current.appearance || 'default') : 'default';
    SessionAppearanceChoice.set(chosen);
    return chosen;
  }

  render(): ReactElement {
    if (!this.resolved) return <div className="min-h-screen fc-canvas" />;
    if (this.loadFailed) {
      return (
      <div className="flex min-h-screen items-center justify-center fc-canvas p-6 ">
        <div className={`w-full max-w-md ${AdminClass.SURFACE} p-8 text-center`}>
          <h1 className="text-lg font-medium fc-tone-text">{AdminI18n.t('shell.workspace.unavailable')}</h1>
          <p className="mt-2 text-sm fc-tone-muted">
            {AdminI18n.t('shell.workspace.unavailableText')}
          </p>
          <Button type="button" variant={ButtonVariant.PRIMARY} className="mt-6" onClick={this.reload}>
            {AdminI18n.t('common.reload')}
          </Button>
        </div>
      </div>
      );
    }
    return <>{this.children}</>;
  }
}
