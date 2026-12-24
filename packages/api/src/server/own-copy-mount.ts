import { Router } from 'express';
import { OwnCopyDesk, PluginManager, ThemeManager } from '@fromcode119/core';
import { OwnCopyController } from '@api/controllers/system/own-copy-controller';
import { OwnCopyRouter } from '@api/routes/own-copy-router';
import { OwnCopyArrival } from '@api/services/own-copy/own-copy-arrival';
import { OwnCopyPacker } from '@api/services/own-copy/own-copy-packer';
import { TenantAdminService } from '@api/services/tenants/tenant-admin-service';

/** Gives the platform its package builder, puts in place the site this server came with, and answers with the route the packages are downloaded from. */
export class OwnCopyMount {
  static router(manager: PluginManager, themeManager: ThemeManager, uploadsDir: string): Router {
    const sites = new TenantAdminService(manager, themeManager, uploadsDir);
    OwnCopyDesk.usePacker(new OwnCopyPacker(manager, themeManager, sites));
    new OwnCopyArrival(manager, sites).watch();
    return new OwnCopyRouter(new OwnCopyController(manager)).router;
  }
}
