import { AdminSchemaLocalizer, RequestContextUtils, TenantMode } from '@fromcode119/core';
import { Request } from 'express';
import { SystemControllerRuntime } from '@api/controllers/system/system-controller-runtime';
import { SiteBehindPlatformPage } from '@api/services/request/site-behind-platform-page';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';
import { AdminNavigationScopeFilter } from '@api/services/system/admin-navigation-scope-filter';
import { IAdminNavigation } from '@api/services/system/interfaces/admin-navigation.interface';

/**
 * The console's menu for one request, in the reader's language and for the scope the request is in.
 *
 * Two filters, one place. Platform-only entries (Sites, Sources) never reach a tenant admin's payload;
 * site-only entries never reach an operator standing on no site, because with no tenant bound their
 * screens would answer zero rows and say nothing about why. Both are applied server side: hiding in the
 * client would still hand the payload out.
 */
export class AdminNavigationPayload {
  constructor(
    private readonly runtime: SystemControllerRuntime,
    private readonly localizer: AdminSchemaLocalizer,
    private readonly isPlatformAdmin: boolean,
  ) {}

  /** The menu of the scope this runs in, and which paths it withheld. */
  of(metadata: any): IAdminNavigation {
    const labels = new Map<string, string>((metadata.plugins || []).map((plugin: any) => [plugin.slug, String(plugin.admin?.label || '')]));
    const menu = AdminNavigationScopeFilter.apply(this.localizer.menu(metadata.menu || [], (slug) => labels.get(slug) || ''), this.isPlatformAdmin);
    const panel = AdminNavigationScopeFilter.applyToPanel(
      this.localizer.panel(metadata.secondaryPanel || this.runtime.buildDefaultSecondaryPanel(), 'system'),
      this.isPlatformAdmin,
    );
    return {
      menu: menu.menu,
      secondaryPanel: panel.panel,
      siteScopedPaths: [...new Set([...menu.removedPaths, ...panel.removedPaths])],
      platformScopedPaths: [...new Set([...menu.platformPaths, ...panel.platformPaths])],
    };
  }

  /**
   * The menu of the OTHER scope: the platform's pages for a site's page, the site's own for a platform
   * page. The console draws both in one column, so neither disappears when the other is opened.
   *
   * `null` when there is no other: tenancy off, an account that does not run the platform, an address
   * bound to one site, or a platform page with no site behind it.
   */
  async counterpart(req: Request): Promise<Pick<IAdminNavigation, 'menu' | 'secondaryPanel'> | null> {
    if (!TenantMode.isEnabled() || !this.isPlatformAdmin) return null;
    if (WorkspaceHostService.of(req) || WorkspaceHostService.customerConsoleOf(req)) return null;
    const read = async () => {
      const { menu, secondaryPanel } = this.of(await this.runtime.manager.getAdminMetadata());
      return { menu, secondaryPanel };
    };
    if (AdminNavigationScopeFilter.hasSite()) {
      const store = RequestContextUtils.storage.getStore();
      return RequestContextUtils.storage.run({ ...store, tenantId: undefined }, () => this.runtime.db.withPlatformAdmin(read));
    }
    return SiteBehindPlatformPage.of(req) ? SiteBehindPlatformPage.run(req, this.runtime.db, read) : null;
  }
}
