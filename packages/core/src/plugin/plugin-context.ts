import { InjectionTarget } from '@core/enums/injection-target.enum';
import { ScheduleType } from '@fromcode119/scheduler';
import { RuntimeModuleKind } from '@core/plugin/services/enums/runtime-module-kind.enum';
import { ExtensionKind } from '@core/plugin/enums/extension-kind.enum';
import { ExtensionScope } from '@core/plugin/enums/extension-scope.enum';
import { IPluginContextDb } from '@core/plugin/interfaces/plugin-context-db.interface';
import { IMediaManager } from '@fromcode119/media';
import { ICacheManager } from '@fromcode119/cache';
import { ICollection } from '@core/collections/interfaces/collection.interface';
import { IPluginSettingsSchema } from '@core/plugin/interfaces/plugin-settings-schema.interface';
import { IEntityParseOptions } from '@core/entity/interfaces/entity-parse-options.interface';
import { IEntityParseResult } from '@core/entity/interfaces/entity-parse-result.interface';
import { IMiddlewareConfig } from '@core/interfaces/middleware-config.interface';
import { IPluginHealthProbeResult } from '@core/plugin/interfaces/plugin-health-probe-result.interface';
import { NamespacedPluginsFacade } from '@core/plugin/namespaced-plugins-facade';
import { IPluginContextHooks } from '@core/plugin/interfaces/plugin-context-hooks.interface';
import { IPluginContextEvents } from '@core/plugin/interfaces/plugin-context-events.interface';
import { IPluginContextCapabilities } from '@core/plugin/interfaces/plugin-context-capabilities.interface';
import { IPluginContextAuth } from '@core/plugin/interfaces/plugin-context-auth.interface';
import { IPluginPathReadOptions } from '@core/plugin/interfaces/plugin-path-read-options.interface';
import { IPluginContextApi } from '@core/plugin/interfaces/plugin-context-api.interface';
import { IPluginContextLogger } from '@core/plugin/interfaces/plugin-context-logger.interface';
import { IPluginContextIntegrations } from '@core/plugin/interfaces/plugin-context-integrations.interface';
import { IPluginContextMcp } from '@core/plugin/interfaces/plugin-context-mcp.interface';
import { IPluginContextEmail } from '@core/plugin/interfaces/plugin-context-email.interface';
import { IPluginContextJobs } from '@core/plugin/interfaces/plugin-context-jobs.interface';
import { IPluginContextMemo } from '@core/plugin/interfaces/plugin-context-memo.interface';
import { IPluginContextScheduler } from '@core/plugin/interfaces/plugin-context-scheduler.interface';
import { IPluginContextPlugin } from '@core/plugin/interfaces/plugin-context-plugin.interface';
import { IPluginContextPaths } from '@core/plugin/interfaces/plugin-context-paths.interface';
import { IPluginContextPlugins } from '@core/plugin/interfaces/plugin-context-plugins.interface';
import { IPluginContextDependencies } from '@core/plugin/interfaces/plugin-context-dependencies.interface';
import { IPluginContextExtensions } from '@core/plugin/interfaces/plugin-context-extensions.interface';
import { IPluginContextCollections } from '@core/plugin/interfaces/plugin-context-collections.interface';
import { IPluginContextEntities } from '@core/plugin/interfaces/plugin-context-entities.interface';
import { IPluginContextSettings } from '@core/plugin/interfaces/plugin-context-settings.interface';
import { IPluginContextI18n } from '@core/plugin/interfaces/plugin-context-i18n.interface';
import { IPluginContextSecrets } from '@core/plugin/interfaces/plugin-context-secrets.interface';
import { IPluginContextUi } from '@core/plugin/interfaces/plugin-context-ui.interface';
import { IPluginContextRuntime } from '@core/plugin/interfaces/plugin-context-runtime.interface';
import { IPluginContextNotifications } from '@core/plugin/interfaces/plugin-context-notifications.interface';
import { IPluginContextUsers } from '@core/plugin/interfaces/plugin-context-users.interface';
import { IPluginContextPeople } from '@core/plugin/interfaces/plugin-context-people.interface';
import { IPluginContextEntityRecords } from '@core/plugin/interfaces/plugin-context-entity-records.interface';
import { IPluginContextEntityFacts } from '@core/plugin/interfaces/plugin-context-entity-facts.interface';
import { IPluginContextTenants } from '@core/plugin/interfaces/plugin-context-tenants.interface';
import { IPluginContextSigning } from '@core/plugin/interfaces/plugin-context-signing.interface';
import { IPluginContextRealtime } from '@core/plugin/interfaces/plugin-context-realtime.interface';
import { IPluginContextSms } from '@core/plugin/interfaces/plugin-context-sms.interface';
import { IPluginContextPlatform } from '@core/plugin/interfaces/plugin-context-platform.interface';
import { IPluginContextDocuments } from '@core/plugin/interfaces/plugin-context-documents.interface';
import { IPluginContextGeo } from '@core/plugin/interfaces/plugin-context-geo.interface';
import { IPluginContextMeta } from '@core/plugin/interfaces/plugin-context-meta.interface';
import { IPluginContextMedia } from '@core/plugin/interfaces/plugin-context-media.interface';
import { IPluginContextFeatures } from '@core/plugin/interfaces/plugin-context-features.interface';
import { IPluginContextRedirects } from '@core/plugin/interfaces/plugin-context-redirects.interface';
import { IPluginContextRecordVersions } from '@core/plugin/interfaces/plugin-context-record-versions.interface';
import { IPluginContextRoles } from '@core/plugin/interfaces/plugin-context-roles.interface';
import { IPluginContextTheme } from '@core/plugin/interfaces/plugin-context-theme.interface';

export class PluginContext {
  declare readonly db: IPluginContextDb;
  declare readonly api: IPluginContextApi;
  declare readonly hooks: IPluginContextHooks;
  declare readonly events: IPluginContextEvents;
  declare readonly capabilities: IPluginContextCapabilities;
  declare readonly auth: IPluginContextAuth;
  declare readonly logger: IPluginContextLogger;

  declare readonly integrations: IPluginContextIntegrations;

  /** Framework MCP registry — a plugin registers only `<its-slug>.*` tools; see IPluginContextMcp. */
  declare readonly mcp: IPluginContextMcp;

  /**
   * Shortcuts for core integrations
   */
  declare readonly storage: IMediaManager;
  /** The platform mailer plus the do-not-email list and the per-plugin additions — see IPluginContextEmail. */
  declare readonly email: IPluginContextEmail;
  declare readonly cache: ICacheManager;
  /** Answers kept per site until the site changes — see IPluginContextMemo. */
  declare readonly memo: IPluginContextMemo;

  declare readonly redis: any;
  declare readonly fetch: (url: string, init?: any) => Promise<any>;
  declare readonly jobs: IPluginContextJobs;

  declare readonly scheduler: IPluginContextScheduler;

  declare readonly plugin: IPluginContextPlugin;

  declare readonly paths: IPluginContextPaths;

  declare readonly plugins: IPluginContextPlugins;

  declare readonly dependencies: IPluginContextDependencies;

  declare readonly extensions: IPluginContextExtensions;

  // Content Management
  declare readonly collections: IPluginContextCollections;

  declare readonly entities: IPluginContextEntities;

  // Plugin Settings
  declare readonly settings: IPluginContextSettings;

  declare readonly i18n: IPluginContextI18n;

  /** Credentials at rest, on the framework's key — so no plugin ships an encryption scheme. */
  declare readonly secrets: IPluginContextSecrets;

  /** Installable versions this plugin offers, merged into the catalogue the admin already reads. */
  declare readonly catalog: {
    contribute(list: () => Promise<Array<Record<string, unknown>>> | Array<Record<string, unknown>>): void;
    withdraw(): void;
  };

  /**
   * Shortcut for i18n.t. Optional `locale` renders in a specific language (e.g. a customer's locale for an
   * order email) instead of the platform default.
   */
  declare readonly t: (key: string, params?: Record<string, any>, locale?: string) => string;

  declare readonly ui: IPluginContextUi;

  declare readonly runtime: IPluginContextRuntime;

  /**
   * Platform notifications. The framework owns BOTH recipient resolution AND delivery — a plugin
   * supplies only the message content; it never resolves users/roles or loops over recipients itself.
   * This is the sanctioned replacement for any plugin-local "find the admins and email each one" code.
   */
  declare readonly notifications: IPluginContextNotifications;

  declare readonly users: IPluginContextUsers;

  /**
   * Canonical person/identity surface (the `people` table). Serves account holders,
   * family members, and email-only contacts. Use instead of querying SystemTable.PEOPLE
   * or any plugin-local people store directly.
   */
  declare readonly people: IPluginContextPeople;

  /**
   * Entity-records registry. Register a provider that returns the records this
   * plugin owns for a given person (invoices, declarations, agreements, orders, …).
   * The framework aggregates every plugin's records into one grouped timeline for
   * the Person 360 / partner-CRM view. namespace + slug are taken from the manifest.
   */
  declare readonly entityRecords: IPluginContextEntityRecords;

  /** Facts one plugin holds about another plugin's records (a product's rating), exchanged by entity kind. */
  declare readonly entityFacts: IPluginContextEntityFacts;

  /**
   * "Needs you" registry. Register a provider returning what THIS plugin considers unfinished work
   * for the dashboard's attention list — orders nobody fulfilled, submissions nobody answered.
   * Called on dashboard load, so it must be one cheap query; slow providers are dropped.
   */
  declare readonly attention: {
    registerProvider(input: { key: string; label: string; resolve: () => Promise<unknown[]> | unknown[] }): void;
    unregister(key: string): void;
  };

  /**
   * Read-only access to the system meta store.
   * Use instead of querying SystemTable.META directly.
   */
  declare readonly meta: IPluginContextMeta;
  /**
   * Work that belongs to every site, for code that runs outside a request.
   *
   * See {@link IPluginContextTenants}. A plugin's `onInit` has no tenant, so a tenant-scoped query
   * made there is skipped or refused — `context.tenants.forEach` is how that work is expressed.
   */
  declare readonly tenants: IPluginContextTenants;
  /** Signatures for the links this plugin hands out, on a key it never sees. See {@link IPluginContextSigning}. */
  declare readonly signing: IPluginContextSigning;
  /** Live events to the browsers this plugin admitted to a room. See {@link IPluginContextRealtime}. */
  declare readonly realtime: IPluginContextRealtime;
  /** For a plugin that PROVIDES text messages. See {@link IPluginContextSms}. */
  declare readonly sms: IPluginContextSms;
  declare readonly platform: IPluginContextPlatform;
  declare readonly geo: IPluginContextGeo;
  /** A page this plugin wrote, printed as a PDF. See {@link IPluginContextDocuments}. */
  declare readonly documents: IPluginContextDocuments;
  /**
   * Run this plugin's schema migrations on the FRAMEWORK's DDL connection.
   *
   * The request connection is a non-owner role and cannot ALTER tables, so a plugin that runs its
   * own DDL through `context.db` fails with "must be owner of table …". Plugins declare WHAT to
   * migrate; the framework decides which connection runs it, and audits the run.
   */
  declare readonly migrations: { run: (migrations: Array<{ up: (db: any) => Promise<void> }>) => Promise<void> };

  /**
   * Read-only access to the system media library. Use instead of querying SystemTable.MEDIA directly.
   */
  declare readonly media: IPluginContextMedia;
  /** Add rules to the site's redirect store — add-only, never overwrites an existing rule. */
  declare readonly redirects: IPluginContextRedirects;
  /** The features this plugin declares, and whom the site opened them to. */
  declare readonly features: IPluginContextFeatures;

  /**
   * Read-only access to framework-managed record versions (SystemTable.RECORD_VERSIONS).
   * Use instead of querying the system table directly.
   */
  declare readonly recordVersions: IPluginContextRecordVersions;

  /**
   * Role management helpers.
   * Use instead of querying SystemTable.ROLES directly.
   */
  declare readonly roles: IPluginContextRoles;

  declare readonly theme: IPluginContextTheme;
}
