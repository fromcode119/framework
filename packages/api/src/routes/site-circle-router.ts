import { AuthManager } from '@fromcode119/auth';
import { BaseRouter, PluginManager, RouteConstants, SiteCircleService, TenantRegistryService, TenantResolverService } from '@fromcode119/core';
import type { IDatabaseManager } from '@fromcode119/database';
import { SiteCircleController } from '@api/controllers/system/site-circle-controller';
import { PlatformAdminGuard } from '@api/middlewares/platform-admin-guard';
import { SystemBackupRepository } from '@api/repositories/system-backup-repository';

/**
 * `/system/admin/circles` — which sites share one account and one sign-in. Platform admins only: a
 * circle joins sites, so no single site's administrator may decide it.
 */
export class SiteCircleRouter extends BaseRouter {
  private readonly controller: SiteCircleController;

  constructor(manager: PluginManager, private readonly auth: AuthManager, private readonly platformAdmin: PlatformAdminGuard) {
    super();
    // The owner connection, like the site registry this writes beside.
    const db = ((manager as any).schemaDb ?? manager.db) as IDatabaseManager;
    const registry = new TenantRegistryService(db, TenantResolverService.shared(manager.db));
    this.controller = new SiteCircleController(new SiteCircleService(db, registry), new SystemBackupRepository(manager.db));
  }

  protected registerRoutes(): void {
    const admin = this.auth.guard(['admin']);
    const platform = this.platformAdmin.middleware();
    const S = RouteConstants.SEGMENTS;
    this.get(S.CIRCLES_ROOT, admin, platform, this.controller.list);
    this.post(S.CIRCLES_ROOT, admin, platform, this.controller.create);
    this.patch(S.CIRCLES_ID, admin, platform, this.controller.update);
    this.delete(S.CIRCLES_ID, admin, platform, this.controller.remove);
    this.get(S.CIRCLES_ID_ADMINS, admin, platform, this.controller.listAdmins);
    this.post(S.CIRCLES_ID_ADMINS, admin, platform, this.controller.addAdmin);
    this.delete(S.CIRCLES_ID_ADMINS_USER, admin, platform, this.controller.removeAdmin);
  }
}
