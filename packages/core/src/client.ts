/**
 * @fromcode119/core/client — Browser-safe subset of core.
 *
 * This entry point contains ONLY exports that are safe to include in client-side
 * (browser/Next.js client) bundles. All server-only classes are excluded.
 *
 * Excluded (server-only):
 *   - BaseRouter (imports express as a value / runtime dep)
 *   - IntegrationManager (imports @fromcode119/email, @fromcode119/media, @fromcode119/cache)
 *   - ProjectPaths (imports path, fs, process.cwd())
 *   - RequestContextUtils (imports async_hooks / AsyncLocalStorage)
 *   - PluginManager, ThemeManager, SchemaManager, MigrationManager, Seeder, etc.
 *   - DiscoveryService, LifecycleService, RuntimeService, etc.
 *   - All security/backup/management classes
 */

// ── Contracts: every interface and enum of core, generated ──────────────────
export * from '@core/contracts.generated';
// Owned by @fromcode119/scheduler (core depends on it, never the reverse). Re-exported so plugins
// keep importing it from the SDK — two copies meant `task.type === ScheduleType.CRON` was always false.
export { ScheduleType } from '@fromcode119/scheduler/enums/schedule-type.enum';
export { MarketplacePlugin } from '@core/marketplace/marketplace-plugin';
export { PluginFrontendLayoutRegistrar } from '@core/plugin/layout/plugin-frontend-layout-registrar';
export { ThemeFrontendLayoutRegistrar } from '@core/theme/layout/theme-frontend-layout-registrar';
export * from '@core/plugin/plugin-context';
export * from '@core/screenshot';
export * from '@core/collections/collection-list-scopes';

// ── Collections ───────────────────────────────────────────────────────────────
export { RecordVersions } from '@core/collections/record-versions';
export { VersionChangeSummary } from '@core/collections/version-change-summary';
export { CollectionArchive } from '@core/collections/collection-archive';

// ── Capability Registry ───────────────────────────────────────────────────────
export { CapabilityRegistry } from '@core/capabilities';

// ── Logging ───────────────────────────────────────────────────────────────────
export { Logger } from '@core/logging';
export { ApiPermissionRequirement } from '@core/plugin/context/api-permission-requirement';

// ── Constants ─────────────────────────────────────────────────────────────────
export { SystemConstants } from '@core/constants/system.constants';
// The API path catalog on its own: browser code reaches paths through this, so the storefront runtime
// does not carry every system table and settings key that `SystemConstants` also holds.
export { SystemApiPaths } from '@core/constants/system-api-paths.constants';
export { ClientRuntimeConstants } from '@core/constants/client-runtime.constants';
// Pure string composition over RouteConstants — no server imports, safe on the client, and the one
// authority both the router and every link builder read from.
export { FileRoutePaths } from '@core/files/file-route-paths';
export { FileSharePageSlug } from '@core/files/file-share-page-slug';
export { CookieConstants } from '@core/constants/cookie.constants';
export { AdminSiteHeaderConstants } from '@core/constants/admin-site-header.constants';
export { PluginToggleScopeConstants } from '@core/constants/plugin-toggle-scope.constants';
export { AppPathConstants } from '@core/constants/app-path.constants';
export { RuntimeConstants } from '@core/constants/runtime.constants';
export { RuntimeAssetConstants } from '@core/constants/runtime-asset.constants';
export { RuntimeBootHintConstants } from '@core/constants/runtime-boot-hint.constants';
export { RuntimeRegistryAccess } from '@core/runtime-registry-access';
export { RuntimeHostModule } from '@core/constants/runtime-host-module.constants';
export { RuntimeImportMapReadiness } from '@core/runtime-import-map-readiness';
export { RouteConstants } from '@core/constants/route.constants';
export { AccountRouteUtils } from '@core/utils/account-route-utils';
export { RenderLocationUtils } from '@core/utils/render-location-utils';
export { PagePrefetch } from '@core/page-prefetch';
export { PublicListing } from '@core/public-listing/public-listing';
export { PublicRouteConstants } from '@core/constants/public-route.constants';

// ── Utility Classes ───────────────────────────────────────────────────────────
export { EnvUtils } from '@core/utils/env-utils';
export { CoercionUtils } from '@core/utils/coercion-utils';
export { EditorSessionParams } from '@core/editor-session-params';
export { StringUtils } from '@core/utils/string-utils';
export { NumberUtils } from '@core/utils/number-utils';
export { MeasurementSystemUtils } from '@core/utils/measurement-system-utils';
export { TimeFormatUtils } from '@core/utils/time-format-utils';
export { PlatformCountryUtils } from '@core/utils/platform-country-utils';
export { DefaultLocaleOnlyPaths } from '@core/utils/default-locale-only-paths';
export { CountryCodes } from '@core/utils/country-codes';
export { FormatUtils } from '@core/utils/format-utils';
export { ApiRequestError, ApiRequestService, ApiQueryUtils, ApiPathUtils } from '@core/api';
export { AdminUserClient, ApiScopeClient, CollectionScopeClient, SettingsScopeClient, SdkClient, AdminGlobalClient, AdminResourceClient, AdminSdkClient, BrowserStateClient, BrowserFileDownload, StorefrontNoticeClient, SystemAuthClient, SystemAuthSession } from '@core/clients';
export { StorefrontNoticeTone } from '@core/storefront-notice/storefront-notice-tone';
export { StorefrontNoticeDisplay } from '@core/storefront-notice/storefront-notice-display';
export { StorefrontNoticeParam } from '@core/storefront-notice/storefront-notice-param';
export { PluginFrontendRuntimeUtils } from '@core/utils/plugin-frontend-runtime-utils';
export { RouteUtils } from '@core/utils/route-utils';
export { UrlUtils } from '@core/utils/url-utils';
export { ApplicationUrlUtils } from '@core/utils/application-url-utils';
export { LocalPathUtils } from '@core/utils/local-path-utils';
export { CircleSignInPaths } from '@core/utils/circle-sign-in-paths';
export { CircleSignInConstants } from '@core/constants/circle-sign-in.constants';
export { RealtimeRoomClient } from '@core/realtime/realtime-room-client';
export { PushNotificationWorker } from '@core/push/push-notification-worker';
// Browser-safe: a pure Enum over four strings, importing nothing but `Enum` itself. The admin needs
// it because "plugin | theme | appearance | core" was being spelled out by hand in five places —
// once in the form's option list, once in its state, once in its values, once in the ternary that
// read a detected kind, and once more on the page. The list that had never heard of `appearance` is
// how a correctly detected appearance arrived in the dialog as a Plugin.
export { ApplicationHostUtils } from '@core/utils/application-host-utils';
// Both are needed by the admin and frontend Next apps to serve their own internal restart endpoint,
// and neither imports anything server-only — see the notes on those classes.
export { InternalServiceAuth } from '@core/security/internal-service-auth';
export { ProcessRestartService } from '@core/management/process-restart-service';
export { FrameworkReleaseDefaults } from '@core/management/framework-release-defaults';
export { MarketplaceDefaults } from '@core/marketplace/marketplace-defaults';
export { UsageReportDefaults } from '@core/usage-report/usage-report-defaults';
export { RuntimeLocationUtils } from '@core/utils/runtime-location-utils';
export { ConsoleMountConstants } from '@core/constants/console-mount.constants';
export { ConsoleMountUtils } from '@core/utils/console-mount-utils';
export { PublicAssetUrlUtils } from '@core/utils/public-asset-url-utils';
export { SiteIconChoice } from '@core/theme/site-icon/site-icon-choice';
export { SiteIcon } from '@core/theme/site-icon/site-icon';
export { ApiVersionUtils } from '@core/api-version';
export { LocalizationUtils } from '@core/localization';
export { CollectionUtils } from '@core/utils/collection-utils';
export { HookEventUtils } from '@core/hook-events';
// CollectionHookPhase is an Enum CLASS — a VALUE export, or plugins cannot reach `.BEFORE_CREATE` and
// are forced back to raw strings. Only the events interface is type-only.
export { PaginationUtils } from '@core/pagination';
export { RelationUtils } from '@core/relations';
export { ShortcodeUtils } from '@core/shortcodes';
export { RuntimeBridge } from '@core/runtime-bridge';
export { PluginHealthResponseBuilder } from '@core/plugin/plugin-health-response-builder';
export { LoadedPluginHydration } from '@core/plugin/services/runtime/loaded-plugin-hydration';
export { PluginConsentSummary } from '@core/plugin/consent/plugin-consent-summary';
// `PluginPackageLayout` is deliberately NOT here. It imports `fs` and `path` and computes `UI_DIR`
// in a static field initializer, which a bundler cannot prove is side-effect-free — so exporting it
// from this barrel put it in the STOREFRONT RUNTIME BUNDLE, where `path` resolves to the browser
// build's stub and `(void 0).join('src','ui')` threw the moment the script was evaluated. Nothing
// imported it through this entry; it arrived as a passenger of the barrel itself. Server and build
// callers take it from `@fromcode119/core`, which is where it has always been exported too.
//
// `ThemePackageLayout` stays: it touches neither module and resolves names from values it is given.
export { ThemePackageLayout } from '@core/theme/theme-package-layout';
export { ThemeCssVariable } from '@core/theme/theme-css-variable';
export { Plugins } from '@core/plugin/plugins';
export { PluginsFacade } from '@core/plugin/plugins-facade';
export { NamespacedPluginsFacade } from '@core/plugin/namespaced-plugins-facade';
export { PluginsRegistry } from '@core/plugin/plugins-registry';
export * from '@core/data-sources';

// ── Shared Utilities ──────────────────────────────────────────────────────────
export { VersionComparisonService } from '@core/services/version-comparison-service';
export { CoreServices } from '@core/services/core-services';
export { AutocompleteOptionService } from '@core/services/autocomplete-option-service';
export { CollectionIdentityService } from '@core/services/collection-identity-service';
export { EntityValueParserService } from '@core/services/entity-value-parser-service';
export { EntityObjectMapperService } from '@core/services/entity-object-mapper-service';
export { EntityEnumResolverService } from '@core/services/entity-enum-resolver-service';
export { MediaRelationService } from '@core/services/media-relation-service';
export { EntityDefinitionUtils } from '@core/utils/entity-definition-utils';
export { PluginLayoutRegistryService } from '@core/plugin/layout/plugin-layout-registry-service';
export { LayoutResolutionService } from '@core/plugin/layout/layout-resolution-service';
export { LayoutDiagnosticService } from '@core/plugin/layout/layout-diagnostic-service';
export { LayoutLifecycleService } from '@core/plugin/layout/layout-lifecycle-service';
export { LayoutRuntimeBridgeService } from '@core/plugin/layout/layout-runtime-bridge-service';
export { ThemeLayoutOverrideRegistryService } from '@core/theme/theme-layout-override-registry-service';
export { TypeUtils } from '@core/utils/type-utils';

// ── Configuration ─────────────────────────────────────────────────────────────
// EnvConfig is NOT re-exported here. It validates SERVER environment variables (DATABASE_URL,
// JWT_SECRET, …) with a zod schema, which is meaningless in a browser and dragged **59 KB of zod** into
// every client bundle — measured as the single largest module in the storefront's provider graph. It
// stays available from `@fromcode119/core` (the server surface), where it belongs.

// ── Base Classes (no server-only deps) ────────────────────────────────────────
// NOTE: BaseRouter is excluded — it imports express as a value (runtime dep).
// Import from specific files (not the barrel) to avoid BaseRouter being bundled.
// BaseController is safe — it only uses 'import type' for express types.
export { BaseRepository } from '@core/base/base-repository';
export { BaseService } from '@core/base/base-service';
export { BaseController } from '@core/base/base-controller';
export { BaseEntity } from '@core/base/base-entity';
export { BaseEntityCollection } from '@core/base/base-entity-collection';
export { EntityColumn } from '@core/entity-column';

// ── Integrations (registry only — no provider implementations) ───────────────
// IntegrationRegistry is NOT re-exported here. Integrations are configured in ADMIN and their
// credentials are resolved SERVER-side; nothing in any browser bundle — framework, plugin UI or theme —
// referenced it, while it pulled the whole integration service tree (~17 KB) into every client bundle.
// It stays on `@fromcode119/core` for server code.

// ── Interactive Canvas (visual editor primitives) ─────────────────────────────
export { InteractiveCanvas } from '@core/interactive-canvas/view/interactive-canvas-context.client';
export { LiveBlocks } from '@core/live-blocks';
export { LocalizedField } from '@core/view/localized-field.client';
export { PublicSettings } from '@core/public-settings';

// ── Backup enums (browser-safe: pure reactor `Enum` value objects, no fs/express) ─────────────
// The backup SERVICES stay server-only, but the admin UI needs these section/group/kind values at
// runtime (they were plain string-union TYPES before, so they used to erase at the boundary).

// ── Shared UI/runtime enums (browser-safe reactor `Enum` value objects) ───────

// Browser-safe: these carry only labels and identity, and depend on nothing but the Enum base.
// The wizard's driver list and phase. Both are plain `Enum` values with no server reach, and the
// admin needs them to render the first-run screen before any of the server-only code could load.

// Enum classes plugins need to name (they were unreachable, forcing raw-string arguments).
// Owned by @fromcode119/scheduler (core depends on it, never the reverse). Re-exported so plugins
// keep importing it from the SDK — two copies meant `task.type === ScheduleType.CRON` was always false.
// Duplicated in the frontend/admin before this — one class, or a cross-package `===` is always false.
// One owner: the frontend reads it from the `locale_url_strategy` setting and the admin WRITES that
// setting — two classes meant the admin's PATH could never equal the frontend's PATH.
export { FrameworkPageRecipe } from '@core/constants/framework-page-recipe.constants';
