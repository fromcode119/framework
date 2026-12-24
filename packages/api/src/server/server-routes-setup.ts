/** ServerRoutesSetup — registers API routes. Extracted from APIServer (ARC-007). */
import express from 'express';
import { PlatformAdminGuard } from '@api/middlewares/platform-admin-guard';
import { TenantPluginGuard } from '@api/middlewares/tenant-plugin-guard';
import { PluginClientAddressMiddleware } from '@api/middlewares/plugin-client-address-middleware';
import { PlatformAccessResolver } from '@api/services/request/platform-access-resolver';
import { ApiVersionUtils, CollectionWriteBridge, Logger, MediaIngestBridge, PluginManager, SitePreviewGrantService, TenantMembershipService, TenantRegistryService, TenantResolverService, ThemeManager} from '@fromcode119/core';
import { AuthManager } from '@fromcode119/auth';
import { AcmeChallengeStore, AcmeCloudflareTokenStore, CertificateStoreService, EdgeProtectionReader, GeoDatabaseUpdater } from '@fromcode119/core';
import { CoreVersionResolver } from '@api/server/core-version-resolver';
import { SourcesModuleMount } from '@api/server/sources-module-mount';
import { MediaManager } from '@fromcode119/media';
import { RESTController } from '@api/controllers/rest/rest-controller';
import { ApiConfig } from '@api/config/api-config';
import { RouteConstants } from '@fromcode119/core';
import { AuthRouter } from '@api/routes/auth-router';
import { PluginAssetRouter } from '@api/routes/plugins/plugin-asset-router';
import { PluginRouter } from '@api/routes/plugins/plugin-router';
import { PluginSettingsRouter } from '@api/routes/plugins/plugin-settings-router';
import { ThemeRouter } from '@api/routes/themes/theme-router';
import { ThemeAssetRouter } from '@api/routes/themes/theme-asset-router';
import { MarketplaceRouter } from '@api/routes/marketplace';
import { AppearanceRouter } from '@api/routes/appearances';
import { SystemRouter } from '@api/routes/system-router';
import { SitePageAccess } from '@api/services/tenants/site-page-access';
import { SystemSettingsAccess } from '@api/controllers/system/system-settings-access';
import { TenantAdminRouter } from '@api/routes/tenant-admin-router';
import { SiteCircleRouter } from '@api/routes/site-circle-router';
import { OwnCopyMount } from '@api/server/own-copy-mount';
import { SitePreviewRouter } from '@api/routes/site-preview-router';
import { SitePreviewController } from '@api/controllers/system/site-preview-controller';
import { SitePreviewService } from '@api/services/tenants/site-preview-service';
import { ServerUploadsConfigService } from '@api/server/server-uploads-config-service';
import { ScimRouter } from '@api/routes/scim-router';
import { UserPermissionChecker } from '@fromcode119/auth';
import { MediaRouter } from '@api/routes/media-router';
import { OAuthRoutesMount } from '@api/server/oauth-routes-mount';
import { ScopedKeyRouteGate } from '@api/server/scoped-key-route-gate';
import { McpRouter } from '@api/routes/mcp-routes';
import { HostPermitRouter } from '@api/routes/host-permit-router';
import { RoutingRouter } from '@api/routes/routing-router';
import { StorefrontInternalRoutesMount } from '@api/server/storefront-internal-routes-mount';
import { EdgeRoutesMount } from '@api/server/edge-routes-mount';
import { UpdaterRouter } from '@api/routes/updater-router';
import { UpdaterStatusStore } from '@api/services/system/updater-status-store';
import { SetupStatusRouter } from '@api/routes/setup-status-router';
import { CertificateAdminRouter } from '@api/routes/certificate-admin-router';
import { GeoAdminRouter } from '@api/routes/geo-admin-router';
import { JobsAdminRouter } from '@api/routes/jobs-admin-router';
import { EmailLogAdminRouter } from '@api/routes/email-log-admin-router';
import { MonitoringAdminRouter } from '@api/routes/monitoring-admin-router';
import { SchemaOrphanAdminRouter } from '@api/routes/schema-orphan-admin-router';
import { CertificateAdminService } from '@api/services/certificates/certificate-admin-service';
import { AcmeChallengeRouter } from '@api/routes/acme-challenge-router';
import { PlatformRobotsRouter } from '@api/routes/platform-robots-router';
import { CertificatesInternalRouter } from '@api/routes/certificates-internal-router';
import { MediaIngestService } from '@api/services/media-ingest-service';
import { McpFrameworkToolsRegistrar } from '@api/controllers/mcp/mcp-framework-tools-registrar';
import { PeopleManagementService } from '@api/services/people-management-service';
import { UserManagementService } from '@api/services/user-management-service';
import { McpAuditRecorder } from '@api/controllers/mcp/mcp-audit-recorder';
import { FilesRouter } from '@api/routes/files-router';
import { VersioningRouter } from '@api/routes/versioning';
import { CollectionRouter } from '@api/routes/collection-router';
import { BaseCollectionRouter } from '@api/routes/base-collection-router';
import { CollectionMiddleware } from '@api/middlewares/collection-middleware';
import { SwaggerGenerator } from '@api/swagger';
import { DeveloperPortalHtml } from '@api/utils/developer-portal-html';
import { GraphQLService } from '@api/services/graph-ql-service';
import { createHandler } from 'graphql-http/lib/use/express';
import { PluginReadRoutes } from '@api/server/plugin-read-routes';

export class ServerRoutesSetup {
  constructor(
    private readonly app: express.Application,
    private readonly pluginRouter: express.Router,
    private readonly manager: PluginManager,
    private readonly themeManager: ThemeManager,
    private readonly auth: AuthManager,
    private readonly mediaManager: MediaManager,
    private readonly restController: RESTController,
    private readonly graphQLService: GraphQLService,
    private readonly getMaintenanceStatus: () => Promise<boolean>,
    private readonly logger: Logger,
    /** The live settings map, so routes read operator-tunable limits at request time. */
    private readonly settingsCache: Map<string, string> = new Map(),
  ) {}

  async setupRoutes() {
    // The canonical in-plugin collection write path: `context.collections.update()` forwards here,
    // so a plugin write goes through the SAME controller an admin save does — access policy,
    // validation and collection lifecycle hooks included. Pushed into core (core cannot import api).
    CollectionWriteBridge.install(async (collectionSlug, id, data, actor) => {
      const collection = this.manager.getCollections().find((candidate) => candidate.slug === collectionSlug);
      if (!collection) throw new Error(`Unknown collection "${collectionSlug}".`);
      return this.restController.update(collection, {
        body: data, query: {}, params: { id: String(id) }, user: actor, headers: {}, cookies: {},
      });
    });
    // `context.media.ingest()` lands here — the same guarded store the MCP media tools use, capped at
    // the admin upload limit.
    MediaIngestBridge.install((input) => new MediaIngestService((this.manager as any).db, this.mediaManager).ingest(input, MediaIngestService.UPLOAD_MAX_BYTES));
    CollectionWriteBridge.installCreate(async (collectionSlug, data, actor) => {
      const collection = this.manager.getCollections().find((candidate) => candidate.slug === collectionSlug);
      if (!collection) throw new Error(`Unknown collection "${collectionSlug}".`);
      return this.restController.create(collection, {
        body: data, query: {}, params: {}, user: actor, headers: {}, cookies: {},
      });
    });

    const healthHandler = async (req: any, res: any) => res.json({ status: 'ok', version: CoreVersionResolver.resolve(), maintenance: await this.getMaintenanceStatus(), bypass: !!(req.user?.roles?.includes('admin')) });
    this.app.get(ApiConfig.getInstance().probeRoutes.HEALTH, healthHandler); this.app.get(ApiConfig.getInstance().probeRoutes.READY, healthHandler);
    this.app.get(`${ApiVersionUtils.API_BASE_PATH}${ApiConfig.getInstance().probeRoutes.HEALTH}`, healthHandler);
    this.app.get(`${ApiVersionUtils.API_BASE_PATH}${ApiConfig.getInstance().probeRoutes.READY}`, healthHandler);
    this.app.get(ApiConfig.getInstance().routes.system.HEALTH, healthHandler);

    const vPrefix = ApiConfig.getInstance().prefixes.API;
    this.app.use(new ScopedKeyRouteGate(this.manager).middleware()); // an app's key reaches only what it was approved for
    this.app.all(`${vPrefix}/graphql`, (req, res, next) => { createHandler({ schema: this.graphQLService.generateSchema(), context: { req } })(req, res, next); });

    // Live OpenAPI spec (self-generates from the running collection schemas) and its public Redoc
    // developer portal. Both paths come from the route config — no string-munging one from the other.
    const systemRoutes = ApiConfig.getInstance().routes.system;
    this.app.get(systemRoutes.OPENAPI, (_req, res) => res.json(SwaggerGenerator.generate(this.manager.getCollections())));
    this.app.get(systemRoutes.DOCS, (_req, res) => res.type('html').send(DeveloperPortalHtml.render(systemRoutes.OPENAPI)));
    const { AUTH, PLUGINS, MARKETPLACE, THEMES, APPEARANCES, SOURCES, SYSTEM, MEDIA, FILES, VERSIONS } = RouteConstants.SEGMENTS;
    const vApi = express.Router();
    const pluginAssetRouter = new PluginAssetRouter(this.manager).router;
    const themeAssetRouter = new ThemeAssetRouter(this.themeManager).router;
    // One resolver, shared by the guards AND the list filters, so "who is a platform admin" is
    // answered in exactly one place and memoised per request.
    const platformAccess = new PlatformAccessResolver((this.manager as any).schemaDb ?? this.manager.db);
    const platformAdmin = new PlatformAdminGuard(platformAccess);
    const tenantPlugin = new TenantPluginGuard(platformAccess);

    const uploadsDir = ServerUploadsConfigService.resolve((this.manager as any).projectRoot || process.cwd(), this.mediaManager ?? undefined).uploadDir;
    vApi.use(AUTH, new AuthRouter(this.manager, this.auth, { themeManager: this.themeManager, uploadsDir }).router);
    vApi.use(PLUGINS, new PluginClientAddressMiddleware().middleware());
    vApi.use(PLUGINS, pluginAssetRouter);
    vApi.use(PLUGINS, new PluginRouter(this.manager, this.auth, platformAdmin).router);
    vApi.use(PLUGINS, new PluginSettingsRouter(this.manager, this.auth, tenantPlugin, platformAdmin).router);
    // Before every plugin's own routes: a declared read route is answered without the plugin's process.
    vApi.use(PLUGINS, new PluginReadRoutes(this.manager, this.restController).handle);
    vApi.use(PLUGINS, this.pluginRouter);
    vApi.use(MARKETPLACE, new MarketplaceRouter(this.manager, this.auth, platformAdmin).router);
    vApi.use(THEMES, themeAssetRouter);
    vApi.use(THEMES, new ThemeRouter(this.themeManager, this.auth, platformAdmin).router);
    vApi.use(APPEARANCES, new AppearanceRouter(this.auth, platformAdmin, this.manager.db).router);
    // Sources is framework surface, mounted like every other framework router — see SourcesModuleMount.
    vApi.use(SOURCES, await SourcesModuleMount.router(this.manager, this.auth, platformAdmin));
    const system = new SystemRouter(this.manager, this.themeManager, this.auth, this.restController, platformAdmin);
    const previews = new SitePreviewService(
      TenantResolverService.shared((this.manager as any).db),
      new SitePreviewGrantService((this.manager as any).db),
      new TenantMembershipService((this.manager as any).db), (this.manager as any).db,
    );
    const pages = new SitePageAccess(TenantResolverService.shared((this.manager as any).db), previews);
    this.registerCoreExtensionRoutes(vApi, system.settings, pages);
    vApi.use(SYSTEM, system.router);
    // Sites and circles: platform admins only, under SYSTEM at their own prefix so `/:id` shadows no system route.
    vApi.use(`${SYSTEM}${RouteConstants.SEGMENTS.ADMIN_TENANTS}`, new TenantAdminRouter(this.manager, this.themeManager, uploadsDir, this.auth, platformAdmin).router);
    vApi.use(`${SYSTEM}${RouteConstants.SEGMENTS.ADMIN_CIRCLES}`, new SiteCircleRouter(this.manager, this.auth, platformAdmin).router);
    // Site preview is NOT on the registry router above: half of it is asked for on the SITE'S host, with no
    // admin session to guard it, and the rest is open to a site's own administrator. See SitePreviewRouter.
    vApi.use(
      `${SYSTEM}${RouteConstants.SEGMENTS.SITE_PREVIEW}`,
      new SitePreviewRouter(
        new SitePreviewController(previews, new SitePreviewGrantService((this.manager as any).db)),
        this.auth,
      ).router,
    );
    vApi.use(`${SYSTEM}${RouteConstants.SEGMENTS.OWN_COPY}`, OwnCopyMount.router(this.manager, this.themeManager, uploadsDir));
    // TLS certificates for the hosts the platform serves. Platform admins only, like the registry
    // above: a certificate covers one site's host but lives in a table every site is served from.
    vApi.use(
      `${SYSTEM}${RouteConstants.SEGMENTS.ADMIN_CERTIFICATES}`,
      new CertificateAdminRouter(
        new CertificateAdminService(
          new CertificateStoreService((this.manager as any).db),
          new TenantRegistryService((this.manager as any).db, TenantResolverService.shared((this.manager as any).db)),
          new AcmeCloudflareTokenStore((this.manager as any).db),
          undefined,
          undefined,
          this.settingsCache,
        ),
        this.auth,
        platformAdmin,
      ).router,
    );
    const edgeStops = new EdgeRoutesMount(this.manager, this.auth, platformAdmin, this.settingsCache).mount(vApi, `${SYSTEM}${RouteConstants.SEGMENTS.ADMIN_EDGE_STOPS}`, `${SYSTEM}${RouteConstants.SEGMENTS.ADMIN_EDGES}`);
    // The platform's IP-location database (Settings → Infrastructure). Platform admins only.
    vApi.use(
      `${SYSTEM}${RouteConstants.SEGMENTS.ADMIN_GEO}`,
      new GeoAdminRouter(GeoDatabaseUpdater.for((this.manager as any).db, this.logger), this.auth, platformAdmin).router,
    );
    vApi.use(`${SYSTEM}${RouteConstants.SEGMENTS.ADMIN_MONITORING}`, new MonitoringAdminRouter(this.manager, this.auth, platformAdmin).router); // Health page, platform admins
    vApi.use(`${SYSTEM}${RouteConstants.SEGMENTS.ADMIN_JOBS}`, new JobsAdminRouter(this.manager, this.auth, platformAdmin).router); // System → Jobs; queue platform-only
    vApi.use(`${SYSTEM}${RouteConstants.SEGMENTS.ADMIN_EMAILS}`, new EmailLogAdminRouter(this.manager, this.auth, platformAdmin).router); // System → Emails
    // The database-schema review (Settings → Infrastructure): columns nothing declares, and dropping one. Platform admins only.
    vApi.use(`${SYSTEM}${RouteConstants.SEGMENTS.ADMIN_SCHEMA_ORPHANS}`, new SchemaOrphanAdminRouter(this.manager, this.auth, platformAdmin).router);
    // SCIM 2.0 provisioning — token-authenticated (not session), mounted at the standard /scim/v2 base.
    vApi.use(RouteConstants.SEGMENTS.SCIM_BASE, new ScimRouter(this.manager, this.auth).router);
    vApi.use(MEDIA, new MediaRouter(this.manager, this.auth, this.mediaManager).router);
    vApi.use(FILES, new FilesRouter(this.manager, this.auth, this.mediaManager, this.settingsCache).router);
    vApi.use(VERSIONS, new VersioningRouter(this.manager, this.auth, this.restController).router);

    // The generic MCP surface. Token-authenticated only (see `AuthManager.requireApiToken`), reading the ONE shared
    // registry so the stdio transport, the hosted transport and the in-process Admin Assistant never disagree.
    const mcpRegistry = McpFrameworkToolsRegistrar.ensure({ db: (this.manager as any).db, people: new PeopleManagementService((this.manager as any).db, new UserManagementService((this.manager as any).db, this.auth, this.manager)), mediaManager: this.mediaManager, settingsCache: this.settingsCache, hooks: this.manager.hooks, logger: this.logger });
    vApi.use(McpRouter.create({
      registry: mcpRegistry,
      // The platform's OWN checker, not a hand-rolled match. An earlier version compared
      // `getUserPermissions().includes(permission)`, which cannot understand the wildcard grants the
      // roles table actually stores — the admin role holds `*`, so a full admin was refused every
      // tool. Unit tests injected a stub checker and never saw it; the first real request did.
      permissions: new UserPermissionChecker((this.manager as any).db),
      audit: new McpAuditRecorder(this.logger, this.manager.audit), db: (this.manager as any).db,
      auth: this.auth, settingsCache: this.settingsCache,
      tenants: new TenantRegistryService((this.manager as any).db, TenantResolverService.shared((this.manager as any).db)), memberships: new TenantMembershipService((this.manager as any).db),
    }));
    // The platform as an OAuth 2.1 authorization server on the MCP scopes; its discovery documents go at the host ROOT.
    new OAuthRoutesMount(this.manager, this.auth, mcpRegistry).mount(vApi, this.app);

    // The first-run wizard polls this across the restart that commits its database choice. It has to
    // exist on THIS server too, or the poll never sees the platform come back — see SetupStatusRouter.
    vApi.use(new SetupStatusRouter().router);
    // The platform gateway's host → app map (T6). Secret-only; see RoutingRouter.
    const tenantRegistry = new TenantRegistryService((this.manager as any).db, TenantResolverService.shared((this.manager as any).db));
    vApi.use(new RoutingRouter(tenantRegistry, this.settingsCache, new EdgeProtectionReader((this.manager as any).db, this.settingsCache), edgeStops, () => this.manager.getPlugins(), (this.manager as any).db).router);
    new StorefrontInternalRoutesMount((this.manager as any).db, tenantRegistry).mount(vApi, this.app);
    // The same truth as the routing map, asked one host at a time — what an edge doing on-demand TLS
    // needs at handshake time, when it cannot poll a list or send a header.
    vApi.use(new HostPermitRouter(tenantRegistry, this.settingsCache, (this.manager as any).db).router);
    vApi.use(new UpdaterRouter(new UpdaterStatusStore((this.manager as any).db)).router);
    // The certificates and private keys whatever terminates TLS loads. Secret-only, never cached,
    // and it must never be published through the edge — see CertificatesInternalRouter.
    vApi.use(new CertificatesInternalRouter(new CertificateStoreService((this.manager as any).db)).router);
    vApi.use(new CollectionRouter(this.manager, this.restController).router);
    this.app.use(vPrefix, vApi);
    // A certificate authority proving a host is ours. At the ROOT of every host, over plain HTTP,
    // because that is the path the authority requests and it must answer before the host has a
    // certificate to redirect to.
    this.app.use(AcmeChallengeRouter.MOUNT_PATH, new AcmeChallengeRouter(new AcmeChallengeStore((this.manager as any).db)).router);
    // What a crawler is told about the platform's own hosts. At the ROOT for the same reason as the
    // challenge above — a crawler requests exactly this path — and answered from the operator's
    // indexing setting rather than a hardcoded refusal.
    this.app.use(PlatformRobotsRouter.MOUNT_PATH, new PlatformRobotsRouter().router);
    this.app.use(PLUGINS, pluginAssetRouter);
    this.app.use(THEMES, themeAssetRouter);
    const baseCollectionRouter = new BaseCollectionRouter(this.manager, this.restController).router;
    this.app.use(ApiConfig.getInstance().routes.collections.BASE, baseCollectionRouter);
  }

  private registerCoreExtensionRoutes(vApi: express.Router, settings: SystemSettingsAccess, pages: SitePageAccess): void {
    const registeredRoutes = this.manager.extensions?.getRegisteredApiRoutes?.();
    if (!registeredRoutes || registeredRoutes.size === 0) {
      return;
    }

    for (const factory of registeredRoutes.values()) {
      if (typeof factory !== 'function') continue;

      const registered = factory({
        manager: this.manager,
        themeManager: this.themeManager,
        auth: this.auth,
        restController: this.restController,
        settings,
        pages,
      });
      const basePath = String(registered?.basePath || '').trim().replace(/^\/+/, '');
      if (!basePath || !registered?.router) continue;

      vApi.use(`/${basePath}`, registered.router);
    }
  }

  async registerCoreCollection(slug: string, collection: any) {
    const existing = this.manager.getCollections().find((c) => c.slug === slug);
    if (!existing) {
      (this.manager as any).registeredCollections.set(slug, { collection, pluginSlug: 'system' });
      await this.manager.schemaManager.syncCollection(collection);
    }
  }

  setupPluginCollectionProxy() {
    this.logger.info('Setting up automated Plugin Collection Proxy routes...');
    const middleware = new CollectionMiddleware(this.manager).middleware();
    this.pluginRouter.get('/:pluginSlug/:slug', middleware, (req: any, res) => this.restController.find(req.collection, req, res));
    this.pluginRouter.get('/:pluginSlug/:slug/:id', middleware, (req: any, res) => this.restController.findOne(req.collection, req, res));
    this.pluginRouter.post('/:pluginSlug/:slug', middleware, (req: any, res) => this.restController.create(req.collection, req, res));
    this.pluginRouter.post('/:pluginSlug/:slug/bulk-update', middleware, (req: any, res) => this.restController.bulkUpdate(req.collection, req, res));
    this.pluginRouter.post('/:pluginSlug/:slug/bulk-delete', middleware, (req: any, res) => this.restController.bulkDelete(req.collection, req, res));
    this.pluginRouter.post('/:pluginSlug/:slug/archive', middleware, (req: any, res) => this.restController.archive(req.collection, req, res));
    this.pluginRouter.post('/:pluginSlug/:slug/restore', middleware, (req: any, res) => this.restController.restore(req.collection, req, res));
    this.pluginRouter.put('/:pluginSlug/:slug/:id', middleware, (req: any, res) => this.restController.update(req.collection, req, res));
    this.pluginRouter.patch('/:pluginSlug/:slug/:id', middleware, (req: any, res) => this.restController.update(req.collection, req, res));
    this.pluginRouter.delete('/:pluginSlug/:slug/:id', middleware, (req: any, res) => this.restController.delete(req.collection, req, res));
  }
}
