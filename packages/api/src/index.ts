import { ServerRuntimeLimits } from '@api/server/server-runtime-limits';
import { PluginInstallOperationService } from '@api/services/plugin-install-operation-service';
import express, { Router } from 'express';
import { GracefulHttpShutdown } from '@api/server/graceful-http-shutdown';
import { RealtimeSocketAuthorizer } from '@api/server/realtime-socket-authorizer';
import { ApiWorkerSupervisor } from '@api/server/api-worker-supervisor';
import cookieParser from 'cookie-parser';
import * as http from 'http';
import { PluginManager, ThemeManager, Logger, RecordVersions, WebSocketManager, RealtimeRoomTokens, RealtimeRoomClient, ProcessSignals, RedisProcessSignalTransport, ProcessScratchDirectory, ArchiveUploadSessionService } from '@fromcode119/core';
import { PluginAutoUpdater } from '@api/services/plugin-auto-updater';
import { SystemConstants, ApplicationUrlUtils, LocalizationUtils, PrivateStorageDriverFactory, RouteConstants, AsyncRouteGuard, AuditOutcome, JournalRetentionService, JournalRetentionTargets, GeoDatabaseUpdater, ApiWorkers } from '@fromcode119/core';
import { BackupKeepSync } from '@api/services/backup-keep-sync';
import { AuthManager } from '@fromcode119/auth';
import { MediaManager } from '@fromcode119/media';
import { CacheFactory, CacheManager } from '@fromcode119/cache';
import { RESTController } from '@api/controllers/rest/rest-controller';
import { ApiConfig } from '@api/config/api-config';
import { CoreCollections } from '@api/collections/core';
import { CSRFMiddleware } from '@api/middlewares/csrf-middleware';
import { XSSMiddleware } from '@api/middlewares/xss-middleware';
import { ErrorResponseMiddleware } from '@api/middlewares/error-response-middleware';
import { ServerRequestEntrySetup } from '@api/server/server-request-entry-setup';
import { RateLimitMiddleware } from '@api/middlewares/rate-limit-middleware';
import { SchedulerService } from '@fromcode119/scheduler';
import { GraphQLService } from '@api/services/graph-ql-service';
import { ApiBootstrapService, ServerCorsSetup, ServerAuthSetup, ServerMaintenanceService, ServerMiddlewareSetup, ServerAppUrlReader, ServerRoutesSetup, ServerSettingsService, ServerUploadsConfigService, ServerUploadsStaticSetup } from '@api/server/index';
import { WebhookRouteUtils } from '@api/utils/webhook-route-utils';

export class APIServer {
  public app = express();
  public pluginRouter = express.Router();
  private logger = new Logger({ namespace: 'APIServer' });
  private restController: RESTController;
  private graphQLService: GraphQLService;
  private socket: WebSocketManager;
  private socketAuthorizer: RealtimeSocketAuthorizer;
  private mediaManager!: MediaManager;
  private cache: CacheManager;
  private settingsCache: Map<string, string> = new Map();
  private scheduler: SchedulerService;
  private settingsInterval?: NodeJS.Timeout;
  private settingsService!: ServerSettingsService;
  private corsSetup!: ServerCorsSetup;
  private maintenanceService!: ServerMaintenanceService;
  private authSetup!: ServerAuthSetup;
  private middlewareSetup!: ServerMiddlewareSetup;
  private routesSetup!: ServerRoutesSetup;
  private logRetention!: JournalRetentionService;

  constructor(private manager: PluginManager, private themeManager: ThemeManager, private auth: AuthManager) {
    const cacheDriver = process.env.REDIS_URL ? 'redis' : 'memory';
    const driver = CacheFactory.create(cacheDriver, { url: process.env.REDIS_URL });
    this.cache = new CacheManager(driver);
    if (cacheDriver === 'redis' && ApiWorkers.isMultiProcess()) PluginInstallOperationService.getInstance().useSharedStore(this.cache);
    this.scheduler = manager.scheduler;

    this.restController = new RESTController(
      (manager as any).db, 
      this.auth,
      async (key, value) => {
        this.logger.info(`Setting updated: ${key} = ${value}`);
        this.settingsCache.set(key, value);
        await this.cache.set(`system_setting:${key}`, value);
        BackupKeepSync.onSettingUpdated(key, this.settingsCache, this.logger);
      },
      manager.hooks,
      manager.audit
    );

    // Version snapshots are served by their collection's rules (no password field leaves the API).
    this.restController.versioning.useCollectionLookup((slug) => manager.getCollection(slug)?.collection);
    // A leader's archive reaches the collections that follow its keys, whichever plugin owns them.
    this.restController.archiving.useCollections(() => manager.getCollections());
    this.graphQLService = new GraphQLService(manager, this.restController);
    this.socket = new WebSocketManager(manager.hooks);
    this.socketAuthorizer = new RealtimeSocketAuthorizer(auth, new RealtimeRoomTokens(manager));

    // Seeding DEFAULT settings is platform work, not tenant work: the rows belong to no tenant, and
    // the request connection is a non-owner role with no platform marker, so row-level security
    // refuses its writes. Writing them on the DDL connection is what keeps a fresh install from
    // booting with no `maintenance_mode` row — which fails closed to maintenance ON and 503s every
    // route on the deployment.
    this.settingsService = new ServerSettingsService(
      (manager as any).schemaDb ?? (manager as any).db,
      this.cache,
      this.settingsCache,
      this.logger,
    );
    this.logRetention = new JournalRetentionService(
      (manager as any).db,
      this.logger,
      // The audit journal records its OWN pruning. A record of what happened that can be trimmed
      // leaving no trace of the trimming is not a record; this is the entry that says who went.
      JournalRetentionTargets.all({
        auditAfterPrune: async (summary) => {
          await manager.audit.logAction('system', 'audit.prune', summary.table, AuditOutcome.ALLOWED, {
            retentionDays: summary.retentionDays,
            cutoff: summary.cutoff,
            planned: summary.planned,
            removed: summary.removed,
            owners: summary.owners,
          });
        },
      }),
    );
    ServerRuntimeLimits.apply(this.settingsCache);
    this.corsSetup = new ServerCorsSetup(this.app, this.settingsCache, this.logger, (manager as any).db);
    this.maintenanceService = new ServerMaintenanceService(this.manager, this.cache, this.settingsCache, this.logger);
    this.authSetup = new ServerAuthSetup(this.auth, (manager as any).db, this.logger);
    this.middlewareSetup = new ServerMiddlewareSetup(
      this.app,
      this.auth,
      manager,
      () => this.maintenanceService.getStatus(),
      this.logger,
      () => this.settingsCache.get(SystemConstants.META_KEY.DEFAULT_LOCALE) || '',
    );
    this.routesSetup = new ServerRoutesSetup(this.app, this.pluginRouter, manager, themeManager, this.auth, null as any, this.restController, this.graphQLService, () => this.maintenanceService.getStatus(), this.logger);
  }

  public async initialize() {
    this.logger.info('Initializing API Server infrastructure...');
    // Temporary folders a previous run of this api left behind (an upload cut off by a restart, an import that crashed mid-unpack).
    const sweptScratch = ProcessScratchDirectory.sweepStale();
    ArchiveUploadSessionService.pruneExpiredSessions();
    if (sweptScratch > 0) this.logger.info(`Removed ${sweptScratch} temporary folder(s) left by earlier runs.`);
    // What another api process changes reaches this one's caches (ProcessSignals); one process needs no transport.
    const redisUrl = process.env.REDIS_URL;
    // Not awaited: an unreachable Redis must not hold up boot; signals start once it answers.
    if (redisUrl) void ProcessSignals.use(new RedisProcessSignalTransport(redisUrl)).catch((err) => this.logger.error(`Process signals unavailable; caches stay local to this process: ${err}`));
    
    ServerRequestEntrySetup.apply(this.app);
    
    // Core settings must be synced BEFORE CORS and other middlewares to ensure they have access to latest config
    await this.setupSettingsSync();

    // `_system_logs` had no retention at all, so it grew without bound and buried real warnings.
    // Starts AFTER the settings sync so the declared window is readable; an unset window prunes nothing. First worker only.
    if (ApiWorkers.isFirstWorker()) this.logRetention.start();

    // The IP-location database follows its switch (Settings → Infrastructure): installed and kept
    // current while on, removed while off. Downloaded here only (by the first worker); the extension host reads the file.
    if (ApiWorkers.isFirstWorker()) GeoDatabaseUpdater.for((this.manager as any).db, this.logger).start();
    PluginAutoUpdater.for(this.manager, (this.manager as any).db, this.logger).start(); // marketplace plugins: Settings → Updates switch, hourly

    // Let ApplicationUrlUtils resolve the app URLs from the DB-backed settings, so a URL changed in
    // admin Settings propagates to links, emails and PDFs — not only to CORS. Reads the same sync
    // settings cache CORS uses. See ServerAppUrlReader.
    ServerAppUrlReader.register(this.settingsCache);

    this.corsSetup.setup();

    this.mediaManager = (this.manager as any).storage;
    if (!this.mediaManager) {
      this.logger.warn('Storage integration not initialized. Falling back to default LocalMediaManager.');
      const { StorageFactory } = require('@fromcode119/media');
      const fallback = ServerUploadsConfigService.resolve((this.manager as any).projectRoot || process.cwd(), undefined);
      this.mediaManager = new MediaManager({
        [MediaManager.PUBLIC_SPACE]: StorageFactory.create('local', { uploadDir: fallback.uploadDir, publicUrlBase: fallback.publicUrlBase }),
        [PrivateStorageDriverFactory.SPACE]: PrivateStorageDriverFactory.create(fallback.uploadDir),
      });
    }

    this.routesSetup = new ServerRoutesSetup(this.app, this.pluginRouter, this.manager, this.themeManager, this.auth, this.mediaManager, this.restController, this.graphQLService, () => this.maintenanceService.getStatus(), this.logger, this.settingsCache);

    const uploadsConfig = ServerUploadsStaticSetup.mount(
      this.app,
      (this.manager as any).db,
      (this.manager as any).projectRoot || process.cwd(),
      this.mediaManager, (token) => this.auth.verifyToken(token), // the console's session names its site
    );
    this.logger.info(`Serving static uploads from: ${uploadsConfig.uploadDir} at ${uploadsConfig.publicPath}`);

    const jsonBodyLimit = process.env.API_JSON_BODY_LIMIT || '10mb';
    const formBodyLimit = process.env.API_FORM_BODY_LIMIT || jsonBodyLimit;
    this.app.use(express.json({ limit: jsonBodyLimit, verify: WebhookRouteUtils.keepRawBody }), WebhookRouteUtils.reportBodyParser());
    this.app.use(express.urlencoded({ extended: true, limit: formBodyLimit, verify: WebhookRouteUtils.keepRawBody }));
    this.app.use(new XSSMiddleware().middleware());
    this.app.use(cookieParser());
    this.app.use(new CSRFMiddleware().middleware());

    const apiConfig = ApiConfig.getInstance();
    // The limiter's buckets, budgets, window and bypass list all live in RateLimitMiddleware, which
    // reads the operator's Settings → Security values through the same settings cache the rest of the
    // server uses. This used to be a second, inline copy of that configuration — so a rule added to
    // one limiter silently did not apply to the other.
    this.app.use(`${apiConfig.prefixes.BASE}/`, new RateLimitMiddleware({}, this.settingsCache).middleware());

    this.authSetup.configure();
    await this.registerCoreCollection('users', CoreCollections.user);
    await this.registerCoreCollection('media', CoreCollections.media);
    await this.registerCoreCollection('settings', CoreCollections.settings);
    await this.registerCoreCollection('_system_record_versions', RecordVersions.collection);
    this.setupMiddleware();
    await this.setupRoutes();

    // Plugin handlers are guarded where they are registered (BaseRouter / context.api). Framework
    // handlers registered STRAIGHT onto the app — the maintenance gate, the health and ready probes,
    // the rate limiter — never pass through either, so sweep the app's own stack once, after every
    // route exists and before the error handler is attached. Anything already guarded is skipped.
    AsyncRouteGuard.wrapRouter(this.app as unknown as Router, 'framework');

    // Global Error Handler with CORS support. Every rejected route handler arrives here via
    // AsyncRouteGuard, which is what stops an async rejection from killing the process.
    this.app.use(new ErrorResponseMiddleware(this.logger).middleware());

    this.logger.info('API Server initialized successfully.');
  }

  public async shutdown() {
    this.logger.info('Shutting down API Server...');
    if (this.settingsInterval) {
      clearInterval(this.settingsInterval);
      this.settingsInterval = undefined;
    }
    this.logRetention.stop();
    GeoDatabaseUpdater.for((this.manager as any).db, this.logger).stop();
    PluginAutoUpdater.for(this.manager, (this.manager as any).db, this.logger).stop();
    await this.manager.shutdown();
    this.logger.info('API Server shut down complete.');
  }

  private async setupSettingsSync() {
    await this.settingsService.setupSettingsSync();
    this.settingsService.subscribeToSettingsChanges();
    this.settingsInterval = (this.settingsService as any).settingsInterval;
    BackupKeepSync.apply(this.settingsCache, this.logger);
    // Seed the i18n manager's default locale from the configured platform setting (admin Settings →
    // Localization) so server-rendered legal documents (invoices, payout statements) render in the
    // PLATFORM language rather than the env default — exposed to plugins via context.i18n.defaultLocale().
    const configuredLocale = LocalizationUtils.normalizeLocaleCode(
      this.settingsCache.get(SystemConstants.META_KEY.DEFAULT_LOCALE) || '', { short: true },
    );
    if (configuredLocale) this.manager.i18n.setLocale(configuredLocale);
  }

  private setupMiddleware() {
    this.middlewareSetup.setup();
  }

  private async setupRoutes() {
    return this.routesSetup.setupRoutes();
  }

  private async registerCoreCollection(slug: string, collection: any) {
    return this.routesSetup.registerCoreCollection(slug, collection);
  }

  public setupPluginCollectionProxy() {
    return this.routesSetup.setupPluginCollectionProxy();
  }

  start(port: number = 3000, host: string = '0.0.0.0') {
    const server = http.createServer(this.app);
    const wss = this.socket.initialize(server);

    server.on('upgrade', (request, socket, head) => {
      // A malformed upgrade URL makes `new URL` throw, and an emitter callback has no caller to catch
      // it — that is an uncaughtException, i.e. the process, from an unauthenticated socket. A request
      // we cannot parse is a request we refuse.
      let url: URL;
      try {
        url = new URL(request.url || '', `http://${host}:${port}`);
      } catch {
        socket.destroy();
        return;
      }

      // Under the api's own path, so every host reaches it — a site's storefront hands only `/api/*`
      // to the api, and a visitor in a live chat is on the storefront.
      if (url.pathname !== RealtimeRoomClient.socketPath() || !wss) {
        socket.destroy();
        return;
      }
      // Admitted with an administrator's session or a room token, and bound to that site — see
      // `RealtimeSocketAuthorizer`. A refusal is answered before the upgrade, so no socket exists.
      void this.socketAuthorizer.authorize(request, url).then((binding) => {
        if (!binding) {
          socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
          return;
        }
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request, binding);
        });
      }, () => socket.destroy());
    });

    server.listen(port, host, () => {
      this.logger.info(`Running on http://${host}:${port}`);
      ApiWorkerSupervisor.reportReady(); // plugins are up and it listens: the next api process may start
    });
    new GracefulHttpShutdown(server, this.logger).install();
  }

  static async bootstrap(): Promise<void> {
    // Register the builder BEFORE plugins register, so the first plugin to read
    // `context.extensions.isAvailable()` gets the truth rather than a race.

    return new ApiBootstrapService().bootstrap(
      (manager, themeManager, auth) => new APIServer(manager, themeManager, auth),
    );
  }
}
