import { Router } from 'express';
import { OwnCopyDesk, PluginManager, ThemeManager } from '@fromcode119/core';
import { OwnCopyController } from '@api/controllers/system/own-copy-controller';
import { OwnCopyRouter } from '@api/routes/own-copy-router';
import { OwnCopyPacker } from '@api/services/own-copy/own-copy-packer';
import { TenantAdminService } from '@api/services/tenants/tenant-admin-service';

/** Gives the platform its package builder, and answers with the route the packages are downloaded from. */
export class OwnCopyMount {
  static router(manager: PluginManager, themeManager: ThemeManager, uploadsDir: string): Router {
    OwnCopyDesk.usePacker(new OwnCopyPacker(manager, themeManager, new TenantAdminService(manager, themeManager, uploadsDir)));
    return new OwnCopyRouter(new OwnCopyController(manager)).router;
  }
}
