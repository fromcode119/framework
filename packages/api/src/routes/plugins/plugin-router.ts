import { BaseRouter } from '@fromcode119/core';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { AuthManager } from '@fromcode119/auth';
import { PluginManager } from '@fromcode119/core';
import { PluginController } from '@api/controllers/plugins/plugin-controller';
import { PluginUploadController } from '@api/controllers/plugins/plugin-upload-controller';
import { PluginLifecycleController } from '@api/controllers/plugins/plugin-lifecycle-controller';
import { PluginVersionsController } from '@api/controllers/plugins/plugin-versions-controller';
import { RouteConstants } from '@fromcode119/core';
import { PlatformAdminGuard } from '@api/middlewares/platform-admin-guard';
import { PluginRuntimeController } from '@api/controllers/plugins/plugin-runtime-controller';
import { RunningWorkController } from '@api/controllers/plugins/running-work-controller';
import { EventDeliveryController } from '@api/controllers/plugins/event-delivery-controller';
import { PluginSiteOfferController } from '@api/controllers/plugins/plugin-site-offer-controller';
import { SitePluginUploadController } from '@api/controllers/plugins/site-plugin-upload-controller';
import { ProcessScratchDirectory } from '@fromcode119/core';

export class PluginRouter extends BaseRouter {
  private controller: PluginController;
  private uploadController: PluginUploadController;
  private lifecycleController: PluginLifecycleController;
  private runtimeController: PluginRuntimeController;
  private runningWorkController: RunningWorkController;
  private eventDeliveryController: EventDeliveryController;
  private siteOfferController: PluginSiteOfferController;
  private sitePluginController: SitePluginUploadController;
  private siteUpload: ReturnType<typeof SitePluginUploadController.receiver>;
  private upload: multer.Multer;
  private chunkUpload: multer.Multer;

  constructor(
    private manager: PluginManager,
    private auth: AuthManager,
    private platformAdmin: PlatformAdminGuard,
  ) {
    super();
    this.controller = new PluginController(manager);
    this.uploadController = new PluginUploadController(manager);
    this.lifecycleController = new PluginLifecycleController(manager);
    this.runtimeController = new PluginRuntimeController(manager);
    this.runningWorkController = new RunningWorkController(manager);
    this.eventDeliveryController = new EventDeliveryController(manager);
    this.siteOfferController = new PluginSiteOfferController(manager);
    const uploadsDir = ProcessScratchDirectory.make('fromcode-plugin-uploads-');
    const chunkDir = ProcessScratchDirectory.make('fromcode-plugin-upload-chunks-');
    this.upload = multer({ dest: uploadsDir });
    this.chunkUpload = multer({ dest: chunkDir });
    this.sitePluginController = new SitePluginUploadController(manager);
    this.siteUpload = SitePluginUploadController.receiver(uploadsDir);
  }

  protected registerRoutes(): void {
    // Two tiers. `admin` alone lists what THIS site runs (the controller filters). Everything
    // that touches the shared container — install, update, delete, sandbox, platform config, the
    // marketplace — additionally needs a PLATFORM admin, or one customer could put code on the box
    // every other customer runs on. Single-tenant deployments pass every admin through.
    const platform = this.platformAdmin.middleware();
    this.get('/', this.auth.guard(['admin']), this.controller.list);
    this.get(RouteConstants.SEGMENTS.ACTIVE, this.controller.active);
    this.post(RouteConstants.SEGMENTS.PLUGINS_SLUG_TOGGLE, this.auth.guard(['admin']), platform, this.lifecycleController.toggle);
    this.post(RouteConstants.SEGMENTS.PLUGINS_REAPPROVE_ALL, this.auth.guard(['admin']), platform, this.lifecycleController.reapproveAll);
    this.get(RouteConstants.SEGMENTS.PLUGINS_SLUG_CONSENT, this.auth.guard(['admin']), platform, this.lifecycleController.consent);
    const versions = new PluginVersionsController(this.manager);
    this.get(RouteConstants.SEGMENTS.PLUGINS_SLUG_VERSIONS, this.auth.guard(['admin']), platform, versions.versions);
    this.post(RouteConstants.SEGMENTS.PLUGINS_SLUG_VERSIONS_INSTALL, this.auth.guard(['admin']), platform, versions.installKept);
    // Health is a SITE screen: a site on this platform behaves like its own installation, so it can
    // see whether the plugins IT runs are healthy. The controller filters the report to the bound
    // site's assignment, which is what makes this safe to open — without that filter it would hand
    // one customer every other customer's slugs, held reasons and load errors. In PLATFORM scope it
    // still reports the whole registry, which is the operator's view.
    this.get(RouteConstants.SEGMENTS.PLUGINS_HEALTH, this.auth.guard(['admin']), this.controller.health);
    // Failed event deliveries are the operator's cross-site view: platform admin, like install/update.
    this.get(RouteConstants.SEGMENTS.EVENT_DELIVERIES, this.auth.guard(['admin']), platform, this.eventDeliveryController.list);
    this.post(RouteConstants.SEGMENTS.EVENT_DELIVERIES_RETRY, this.auth.guard(['admin']), platform, this.eventDeliveryController.retry);
    this.get(RouteConstants.SEGMENTS.PLUGINS_SLUG_CONFIG, this.auth.guard(['admin']), platform, this.controller.getConfig);
    this.post(RouteConstants.SEGMENTS.PLUGINS_SLUG_CONFIG, this.auth.guard(['admin']), platform, this.controller.saveConfig);
    this.post(RouteConstants.SEGMENTS.PLUGINS_SLUG_SANDBOX, this.auth.guard(['admin']), platform, this.controller.saveSandboxConfig);
    this.post(RouteConstants.SEGMENTS.PLUGINS_SLUG_LOAD_INSTALLED, this.auth.guard(['admin']), platform, this.lifecycleController.loadInstalled);
    this.delete(RouteConstants.SEGMENTS.PLUGINS_SLUG, this.auth.guard(['admin']), platform, this.lifecycleController.delete);
    // Browsing a catalogue is a SITE action; INSTALLING from it is not, and the two are separated
    // deliberately. A site may look — it has a marketplace of its own, and may point it at its own
    // catalogue (its own `marketplace_url` row) — while `PLUGINS_INSTALL` below stays platform-only, because
    // installing a plugin puts code on the container every customer shares. Per-site plugin install
    // is not merely ungated work: it cannot be safe until the privileged spawner is on the box, since
    // the default launcher does not isolate identity.
    // A site's own uploaded plugins, and switching one of them on or off for itself. Which platform plugins a
    // site has is decided in Platform scope only.
    this.get(RouteConstants.SEGMENTS.PLUGINS_OFFERED, this.auth.guard(['admin']), this.siteOfferController.offered);
    this.post(RouteConstants.SEGMENTS.PLUGINS_SLUG_SITE, this.auth.guard(['admin']), this.siteOfferController.setForSite);
    // A site's OWN plugins: admin only — the installer refuses unless the platform turned uploads on,
    // the server isolates plugin identity, and the package passes the site policy.
    this.get(RouteConstants.SEGMENTS.PLUGINS_MINE_QUOTA, this.auth.guard(['admin']), this.sitePluginController.quota);
    this.post(RouteConstants.SEGMENTS.PLUGINS_MINE_UPLOAD, this.auth.guard(['admin']), this.siteUpload, this.sitePluginController.upload);
    this.delete(RouteConstants.SEGMENTS.PLUGINS_MINE_SLUG, this.auth.guard(['admin']), this.sitePluginController.remove);
    this.get(RouteConstants.SEGMENTS.PLUGINS_MINE_SLUG_CONSENT, this.auth.guard(['admin']), this.sitePluginController.consent);
    this.post(RouteConstants.SEGMENTS.PLUGINS_MINE_SLUG_APPROVE, this.auth.guard(['admin']), this.sitePluginController.approve);
    this.get(RouteConstants.SEGMENTS.PLUGINS_MARKETPLACE, this.auth.guard(['admin']), this.controller.marketplace);
    this.post(RouteConstants.SEGMENTS.PLUGINS_INSTALL, this.auth.guard(['admin']), platform, this.controller.install);
    this.post(RouteConstants.SEGMENTS.PLUGINS_UPDATE_ALL, this.auth.guard(['admin']), platform, (req: any, res: any) => this.controller.updateAll(req, res));
    this.get(RouteConstants.SEGMENTS.PLUGINS_RUNNING_WORK, this.auth.guard(['admin']), platform, (req: any, res: any) => this.runningWorkController.show(req, res));
    this.get(RouteConstants.SEGMENTS.PLUGINS_INSTALL_OPERATION, this.auth.guard(['admin']), platform, this.controller.installOperation);
    this.get(RouteConstants.SEGMENTS.PLUGINS_SLUG_LOGS, this.auth.guard(['admin']), platform, this.controller.logs);
    this.get(RouteConstants.SEGMENTS.PLUGINS_SLUG_RUNTIME, this.auth.guard(['admin']), platform, this.runtimeController.runtime);
    this.post(RouteConstants.SEGMENTS.PLUGINS_UPLOAD_SESSION, this.auth.guard(['admin']), platform, this.uploadController.startUploadSession);
    this.post(RouteConstants.SEGMENTS.PLUGINS_UPLOAD_CHUNK, this.auth.guard(['admin']), platform, this.chunkUpload.single('chunk'), this.uploadController.uploadChunk);
    this.post(RouteConstants.SEGMENTS.PLUGINS_UPLOAD_SESSION_INSPECT, this.auth.guard(['admin']), platform, this.uploadController.inspectStagedUpload);
    this.post(RouteConstants.SEGMENTS.PLUGINS_UPLOAD_INSPECT, this.auth.guard(['admin']), platform, this.upload.single('plugin'), this.uploadController.inspectUpload);
    this.post(RouteConstants.SEGMENTS.PLUGINS_UPLOAD_COMPLETE, this.auth.guard(['admin']), platform, this.uploadController.completeStagedUpload);
    this.post(RouteConstants.SEGMENTS.PLUGINS_UPLOAD, this.auth.guard(['admin']), platform, this.upload.single('plugin'), this.uploadController.upload);
  }
}