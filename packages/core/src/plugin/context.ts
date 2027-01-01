import { RuntimeModuleKind } from '@core/plugin/services/enums/runtime-module-kind.enum';
import { ExtensionScope } from '@core/plugin/enums/extension-scope.enum';
import { PluginContext } from '@core/plugin/plugin-context';
import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { Logger } from '@core/logging';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { ContextSecurityProxy } from '@core/plugin/context/utils';
import { ApiContextProxy } from '@core/plugin/context/api';
import { AuthContextProxy } from '@core/plugin/context/auth';
import { DatabaseContextProxy } from '@core/plugin/context/database';
import { IntegrationsContextProxy } from '@core/plugin/context/integrations';
import { McpContextProxy } from '@core/plugin/context/mcp';
import { JobsContextProxy } from '@core/plugin/context/jobs';
import { MemoContextProxy } from '@core/plugin/context/memo';
import { SchedulerContextProxy } from '@core/plugin/context/scheduler';
import { CollectionsContextProxy } from '@core/plugin/context/collections';
import { I18nContextProxy } from '@core/plugin/context/i18n';
import { EmailContextProxy } from '@core/plugin/context/email';
import { SettingsContextProxy } from '@core/plugin/context/settings';
import { UiContextProxy } from '@core/plugin/context/ui';
import { UsersContextProxy } from '@core/plugin/context/users';
import { PeopleContextProxy } from '@core/plugin/context/people';
import { AttentionContextProxy } from '@core/plugin/context/attention';
import { EntityRecordsContextProxy } from '@core/plugin/context/entity-records';
import { EntityFactsContextProxy } from '@core/plugin/context/entity-facts';
import { MetaContextProxy } from '@core/plugin/context/meta';
import { PluginMetaAccess } from '@core/plugin/context/plugin-meta-access';
import { TenantsContextProxy } from '@core/plugin/context/tenants';
import { SigningContextProxy } from '@core/plugin/context/signing';
import { RealtimeContextProxy } from '@core/plugin/context/realtime';
import { SmsContextProxy } from '@core/plugin/context/sms';
import { PlatformContextProxy } from '@core/plugin/context/platform';
import { DocumentsContextProxy } from '@core/plugin/context/documents';
import { GeoContextProxy } from '@core/plugin/context/geo';
import { MigrationsContextProxy } from '@core/plugin/context/migrations';
import { FeaturesContextProxy } from '@core/plugin/context/features';
import { RedirectsContextProxy } from '@core/plugin/context/redirects';
import { MediaContextProxy } from '@core/plugin/context/media';
import { RecordVersionsContextProxy } from '@core/plugin/context/record-versions';
import { RolesContextProxy } from '@core/plugin/context/roles';
import { NotificationsContextProxy } from '@core/plugin/context/notifications';
import { ThemeContextProxy } from '@core/plugin/context/theme';
import { PluginsFacade } from '@core/plugin/plugins-facade';
import { PluginsManagerResolver } from '@core/plugin/plugins-manager-resolver';
import { PluginPathContextProxy } from '@core/plugin/context/paths';
import { EntitiesContextProxy } from '@core/plugin/context/entities';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { PluginEventDelivery } from '@core/plugin/context/plugin-event-delivery';
import { PluginEventsCapabilities } from '@core/plugin/context/plugin-events-capabilities';
import { RuntimeModuleBridgeGuard } from '@core/plugin/context/runtime-module-bridge-guard';
import { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';
import { SecretsContextProxy } from '@core/plugin/context/secrets';
import { CatalogContextProxy } from '@core/plugin/context/catalog';
import { TenantEnvironmentGate } from '@core/tenant/tenant-environment-gate';
import { PublicNetworkFetch } from '@core/security/public-network-fetch';
import { PluginNetworkDeclaration } from '@core/plugin/consent/plugin-network-declaration';
import { ProjectPaths } from '@core/config/paths';
import { PluginOwners } from '@core/plugin/tenant/plugin-owners';

export class PluginContextFactory {
  static createPluginContext(
  plugin: ILoadedPlugin,
  manager: IPluginManagerInterface,
  rootLogger: Logger
): PluginContext {
      const pluginLogger = rootLogger.child(plugin.manifest.slug);
      const security = ContextSecurityProxy.createSecurityHelpers(plugin, manager, rootLogger);
      const subscribe = (event: string, handler: any, wrap: (h: any) => any) => {
        if (!security.hasCapability('hooks')) security.handleViolation('hooks');
        (handler as any)._wrapped = wrap(handler);
        manager.hooks.on(event, (handler as any)._wrapped);
      };
      const unsubscribe = (event: string, handler: any) => manager.hooks.off(event, (handler as any)._wrapped || handler);
      // The plugin's event / hook / capability surface (instrumented hooks, event contracts,
      // idempotent effects, capability registry access) — built apart in PluginEventsCapabilities.
      const { hooks, events, capabilities } = PluginEventsCapabilities.build(
        plugin, manager, security, pluginLogger, subscribe, unsubscribe,
      );
      // A SITE's own plugin calls no other plugin: an empty resolver answers every lookup with nothing.
      const pluginsFacade = new PluginsFacade(new PluginsManagerResolver(PluginOwners.ownerOf(plugin.manifest.slug) ? new Map() : manager.plugins, true));
      const pathContext = new PluginPathContextProxy(plugin, manager);
      const requireDependency = <TDependency = any>(key: string): TDependency => {
        if (!security.hasCapability('plugins:interact')) security.handleViolation('plugins:interact');
        const separatorIndex = key.indexOf(':');
        const namespace = separatorIndex >= 0 ? key.slice(0, separatorIndex).trim() : '';
        const slug = separatorIndex >= 0 ? key.slice(separatorIndex + 1).trim() : '';
        if (!namespace || !slug) throw new Error(`Invalid dependency key "${key}". Expected "namespace:slug".`);

        const dependency = pluginsFacade.get(namespace, slug);
        if (dependency === null || dependency === undefined) {
          throw new Error(`Missing required dependency: ${key}`);
        }

        return dependency as TDependency;
      };
      const optionalDependency = <TDependency = any>(key: string): TDependency | null => {
        if (!security.hasCapability('plugins:interact')) security.handleViolation('plugins:interact');
        const separatorIndex = key.indexOf(':');
        const namespace = separatorIndex >= 0 ? key.slice(0, separatorIndex).trim() : '';
        const slug = separatorIndex >= 0 ? key.slice(separatorIndex + 1).trim() : '';
        if (!namespace || !slug) throw new Error(`Invalid dependency key "${key}". Expected "namespace:slug".`);

        const dependency = pluginsFacade.get(namespace, slug);
        return dependency === null || dependency === undefined ? null : dependency as TDependency;
      };

      // Built once and shared: `context.people.syncDirectory` reads the plugin's OWN table through this
      // same guarded proxy, so the plugin-isolation guard and camelCase denormalization apply there too.
      const pluginDb = DatabaseContextProxy.createDatabaseProxy(plugin, manager, security) as any;

      const context: PluginContext = {
        db: pluginDb,
        api: ApiContextProxy.createApiProxy(plugin, manager, pluginLogger, security),
        // Instrumented hooks, declared event contracts and idempotent effects (`events`), and the
        // capability registry (`capabilities`) — all built in PluginEventsCapabilities above.
        hooks,
        events,
        capabilities,
        // Fail-closed both ways: with auth wired this adapts the manager to the plugin contract
        // (async, never-throwing `verifyToken` + the synchronous `isAuthenticated`); without it every
        // member denies, so a plugin calls `context.auth.guard([...])` directly with no defensive
        // check. See AuthContextProxy.
        auth: AuthContextProxy.createAuthProxy(manager.auth, manager.db),
        integrations: IntegrationsContextProxy.createIntegrationsProxy(plugin, manager, security) as any,
        mcp: McpContextProxy.createMcpProxy(plugin),

        // Shortcuts for core integrations
        get storage() {
          if (!security.hasCapability('storage')) security.handleViolation('storage');
          return IntegrationsContextProxy.createStorageProxy(plugin, manager, security) as any;
        },
        get email() {
          const email = EmailContextProxy.createEmailProxy(plugin, manager, () => pathContext.resolveActiveThemeSlug(), async (target: string) => {
            // Reading a mailbox is egress like `fetch`: the same capability, the same refusal on a
            // non-production site, and the same audit trail.
            if (!security.hasCapability('network')) security.handleViolation('network');
            PluginNetworkDeclaration.assertReachable(plugin, target, () => manager.audit.logAction(plugin.manifest.slug, 'Mailbox Read', target, 'denied'));
            await new TenantEnvironmentGate(manager.db, manager.audit).assert('network', target, plugin.manifest.slug);
            manager.audit.logAction(plugin.manifest.slug, 'Mailbox Read', target, 'allowed');
          });
          if (security.hasCapability('email')) return email;
          // Declaring an email for the catalog sends nothing, so a plugin that mails only its
          // administrators (through notifications, which needs no capability) may still declare it.
          // Everything else on `email` sends or reads mail and keeps the capability check.
          // Only the declaring member is handed over: the sending object itself never reaches the plugin.
          const registerTemplate = email.registerTemplate.bind(email);
          return Object.freeze({
            registerTemplate,
            get send() { return security.handleViolation('email'); },
          });
        },
        get cache() {
          if (!security.hasCapability('cache')) security.handleViolation('cache');
          return IntegrationsContextProxy.createCacheProxy(plugin, manager, security) as any;
        },

        redis: JobsContextProxy.createRedisProxy(plugin, manager, security),
        fetch: async (url: string, init?: any) => {
          if (!security.hasCapability('network')) {
            security.handleViolation('network');
          }
          // The ONLY egress a sandboxed plugin has, so it is the only place a payment capture or a
          // courier booking can be stopped. Blanket refusal on a non-production site, not a
          // method- or host-based split: the framework cannot tell a Stripe capture from a Stripe
          // list call, and a courier API can use POST for lookups too, so anything finer would fail open.
          await new TenantEnvironmentGate(manager.db, manager.audit).assert('network', url, plugin.manifest.slug);
          // Public internet only: the request leaves from inside the platform's network, where redis,
          // the database and the api itself answer (`PublicNetworkFetch`).
          try {
            const response = await PublicNetworkFetch.fetch(url, init, (host) => PluginNetworkDeclaration.permits(plugin.manifest, plugin.approvedCapabilities || [], host));
            manager.audit.logAction(plugin.manifest.slug, 'Network Request', url, 'allowed');
            return response;
          } catch (error) {
            if (PublicNetworkFetch.isRefusal(error)) manager.audit.logAction(plugin.manifest.slug, 'Network Request', url, 'denied');
            throw error;
          }
        },
        jobs: JobsContextProxy.createJobsProxy(plugin, manager, security) as any,
        memo: MemoContextProxy.createMemoProxy(),
        scheduler: SchedulerContextProxy.createSchedulerProxy(plugin, manager, security),
        logger: {
          info: (msg: string, ...meta: unknown[]) => {
            pluginLogger.info(msg, ...meta);
            manager.writeLog('INFO', Logger.renderLine(msg, meta), plugin.manifest.slug);
          },
          warn: (msg: string, ...meta: unknown[]) => {
            pluginLogger.warn(msg, ...meta);
            manager.writeLog('WARN', Logger.renderLine(msg, meta), plugin.manifest.slug);
          },
          error: (msg: string, ...meta: unknown[]) => {
            pluginLogger.error(msg, ...meta);
            manager.writeLog('ERROR', Logger.renderLine(msg, meta), plugin.manifest.slug);
          },
        },
        plugin: {
          slug: plugin.manifest.slug,
          namespace: String(plugin.manifest.namespace || '').trim(),
          version: plugin.manifest.version,
          dataDir: ProjectPaths.getPluginDataPath(plugin.manifest.slug, PluginOwners.ownerOf(plugin.manifest.slug)),
          rootDir: pathContext.currentPluginRoot,
          config: plugin.manifest.config || {},
        },
        paths: pathContext,
        plugins: {
          namespace: (namespace: string) => {
            if (!security.hasCapability('plugins:interact')) security.handleViolation('plugins:interact');
            return pluginsFacade.namespace(namespace);
          },
          has: (namespace: string, slug: string) => {
            if (!security.hasCapability('plugins:interact')) security.handleViolation('plugins:interact');
            return pluginsFacade.has(namespace, slug);
          },
          get: (namespace: string, slug: string) => {
            if (!security.hasCapability('plugins:interact')) security.handleViolation('plugins:interact');
            return pluginsFacade.get(namespace, slug);
          },
          require: requireDependency,
          optional: optionalDependency,
          isEnabled: (slug: string) => {
            if (!security.hasCapability('plugins:interact')) security.handleViolation('plugins:interact');
            // Both axes, so a plugin asking about a peer gets the answer for the CURRENT tenant.
            // Answering on the platform axis alone would have one plugin call another that this
            // customer does not run.
            return manager.plugins.get(slug)?.state === PluginState.ACTIVE
              && PluginTenantAccess.isEnabledForCurrentTenant(slug);
          },
          emit: (event: string, payload: any) => {
            if (!security.hasCapability('hooks')) security.handleViolation('hooks');
            manager.hooks.emit(event, payload);
          },
          on: (event: string, handler: any) => subscribe(event, handler, (h) => PluginEventDelivery.forPluginEvent(plugin.manifest.slug, h)),
          off: (event: string, handler: any) => unsubscribe(event, handler),
        },
        dependencies: {
          require: requireDependency,
          optional: optionalDependency,
        },
        extensions: {
          installArchive: async (input: { filePath: string; type: ExtensionScope; enable?: boolean; activate?: boolean }) => {
            if (!security.hasCapability('extensions:manage')) {
              security.handleViolation('extensions:manage');
            }

            return manager.installExtensionArchive(input.filePath, input.type, {
              activate: input.activate,
              enable: input.enable,
            });
          },
        },
        users: UsersContextProxy.createUsersProxy(plugin, manager, security),
        people: PeopleContextProxy.createPeopleProxy(plugin, manager, pluginDb, security),
        entityRecords: EntityRecordsContextProxy.createEntityRecordsProxy(plugin),
        entityFacts: EntityFactsContextProxy.createEntityFactsProxy(plugin),
        attention: AttentionContextProxy.createAttentionProxy(plugin),
        meta: PluginMetaAccess.wrap(MetaContextProxy.createMetaProxy(manager), plugin.manifest.slug),
        tenants: TenantsContextProxy.createTenantsProxy(manager, plugin.manifest.slug, security),
        // Signs on the HOST: an isolated plugin has no key to decrypt the signing root with, and must not.
        signing: SigningContextProxy.createSigningProxy(manager, plugin.manifest.slug),
        // Mints and sends on the HOST: the room's sockets are the api's, and so is the key.
        realtime: RealtimeContextProxy.createRealtimeProxy(manager, plugin.manifest.slug),
        // Providers register on the HOST; their `send` is called back in the plugin's own process.
        sms: SmsContextProxy.createSmsProxy(plugin, manager),
        platform: PlatformContextProxy.createPlatformProxy(manager, plugin),
        // Looks up on the HOST: the database file stays with the platform.
        geo: GeoContextProxy.createGeoProxy(),
        documents: DocumentsContextProxy.createDocumentsProxy(manager),
        // Schema migrations run on the framework's DDL connection, never the request role.
        migrations: MigrationsContextProxy.createMigrationsProxy(plugin, manager),
        media: MediaContextProxy.createMediaProxy(manager, security, plugin.manifest.slug),
        redirects: RedirectsContextProxy.createRedirectsProxy(plugin, manager, security),
        features: FeaturesContextProxy.createFeaturesProxy(plugin, manager),
        recordVersions: RecordVersionsContextProxy.createRecordVersionsProxy(manager),
        roles: RolesContextProxy.createRolesProxy(manager, plugin.manifest.slug),
        notifications: NotificationsContextProxy.createNotificationsProxy(manager, plugin.manifest.slug, security),
        theme: ThemeContextProxy.createThemeProxy(plugin, manager),
        entities: EntitiesContextProxy.createEntitiesProxy(),
        collections: CollectionsContextProxy.createCollectionsProxy(plugin, manager, rootLogger, security),
        settings: SettingsContextProxy.createSettingsProxy(plugin, manager),
        i18n: I18nContextProxy.createI18nProxy(plugin, manager, pathContext, security),
        // `secrets`: credentials at rest, on the framework's key. `catalog`: installable versions it can offer.
        secrets: SecretsContextProxy.createSecretsProxy(plugin.manifest.slug),
        catalog: CatalogContextProxy.createCatalogProxy(plugin, security),
        t: (key: string, params?: Record<string, any>, locale?: string) => {
          const i18n = I18nContextProxy.createI18nProxy(plugin, manager, pathContext, security);
          return i18n.t(key, params, locale);
        },
        ui: UiContextProxy.createUiProxy(plugin, manager),
        runtime: {
          registerModule: (name: string, config: { keys: string[], type: RuntimeModuleKind }) => {
            RuntimeModuleBridgeGuard.assert(security, name, config?.keys);
            manager.runtime.registerModule(name, config);
            rootLogger.info(`Plugin "${plugin.manifest.slug}" registered runtime module bridge: ${name} (${config.type})`);
          }
        }
      };

      return context;

  }
}
