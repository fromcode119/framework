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

// ── Types (all safe — no runtime imports) ────────────────────────────────────
export * from '@core/enums';
export * from '@core/interfaces';
export * from '@core/default-page-contract';
export * from '@core/layout';
export * from '@core/plugin/plugin-context';
export * from '@core/screenshot';
export * from '@core/collections/interfaces/collection-input.interface';
export * from '@core/collections/interfaces/collection-list-view.interface';
export * from '@core/collections/interfaces/collection-list-scope.interface';
export * from '@core/collections/collection-list-scopes';
export * from '@core/collections/interfaces/collection-quick-edit.interface';
export * from '@core/collections/interfaces/collection-quick-edit-field.interface';
export * from '@core/collections/interfaces/collection-public-content.interface';
export * from '@core/collections/interfaces/collection-public-content-source.interface';
export * from '@core/interfaces/field-input.interface';
export type { IPersonField } from '@core/plugin/services/people/fields/interfaces/person-field.interface';
export type { IWorkspacePlanGrant } from '@core/tenant/interfaces/workspace-plan-grant.interface';
export type { IPersonFieldInput } from '@core/plugin/services/people/fields/interfaces/person-field-input.interface';
export type { IPersonFieldOption } from '@core/plugin/services/people/fields/interfaces/person-field-option.interface';

// ── Collections ───────────────────────────────────────────────────────────────
export { RecordVersions } from '@core/collections/record-versions';
export { VersionChangeSummary } from '@core/collections/version-change-summary';
export { CollectionArchive } from '@core/collections/collection-archive';

// ── Capability Registry ───────────────────────────────────────────────────────
export { CapabilityRegistry } from '@core/capabilities';
export type { ICapabilityMetadata } from '@core/interfaces/capability-metadata.interface';

// ── Logging ───────────────────────────────────────────────────────────────────
export { Logger } from '@core/logging';
export { LogLevel } from '@core/enums/log-level.enum';
export { AccessLevel } from '@core/plugin/context/enums/access-level.enum';
export { ApiPermissionRequirement } from '@core/plugin/context/api-permission-requirement';
export type { ILoggerOptions } from '@core/interfaces/logger-options.interface';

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
export { CookieSameSite } from '@core/clients/enums/cookie-same-site.enum';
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
export type { IRenderLocation } from '@core/utils/interfaces/render-location.interface';
export { PagePrefetch } from '@core/page-prefetch';
export { PublicListing } from '@core/public-listing/public-listing';
export { PublicListingSurface } from '@core/public-listing/enums/public-listing-surface.enum';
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
export { PlatformCountrySource } from '@core/enums/platform-country-source.enum';
export { EmailDeliveryRoute } from '@core/integrations/enums/email-delivery-route.enum';
export type { IPlatformCountry } from '@core/interfaces/platform-country.interface';
export { FormatUtils } from '@core/utils/format-utils';
export { ApiRequestError, ApiRequestService, ApiQueryUtils, ApiPathUtils } from '@core/api';
export { AdminUserClient, ApiScopeClient, CollectionScopeClient, SettingsScopeClient, SdkClient, AdminGlobalClient, AdminResourceClient, AdminSdkClient, BrowserStateClient, BrowserFileDownload, StorefrontNoticeClient, SystemAuthClient, SystemAuthSession } from '@core/clients';
export type { IApiDownloadOptions } from '@core/clients';
export { StorefrontNoticeTone } from '@core/storefront-notice/storefront-notice-tone';
export { StorefrontNoticeDisplay } from '@core/storefront-notice/storefront-notice-display';
export { StorefrontNoticeParam } from '@core/storefront-notice/storefront-notice-param';
export type { IStorefrontNotice } from '@core/storefront-notice/interfaces/storefront-notice.interface';
export type { IStorefrontNoticeOptions } from '@core/storefront-notice/interfaces/storefront-notice-options.interface';
export type { IBrowserCookieOptions } from '@core/clients';
export { PluginFrontendRuntimeUtils } from '@core/utils/plugin-frontend-runtime-utils';
export { RouteUtils } from '@core/utils/route-utils';
export { UrlUtils } from '@core/utils/url-utils';
export { ApplicationUrlUtils } from '@core/utils/application-url-utils';
export { LocalPathUtils } from '@core/utils/local-path-utils';
export { CircleSignInPaths } from '@core/utils/circle-sign-in-paths';
export { CircleSignInConstants } from '@core/constants/circle-sign-in.constants';
export { CircleRecognition } from '@core/enums/circle-recognition.enum';
export { CircleSignInPage } from '@core/enums/circle-sign-in-page.enum';
export { RealtimeRoomClient } from '@core/realtime/realtime-room-client';
export { PushNotificationWorker } from '@core/push/push-notification-worker';
// Browser-safe: a pure Enum over four strings, importing nothing but `Enum` itself. The admin needs
// it because "plugin | theme | appearance | core" was being spelled out by hand in five places —
// once in the form's option list, once in its state, once in its values, once in the ternary that
// read a detected kind, and once more on the page. The list that had never heard of `appearance` is
// how a correctly detected appearance arrived in the dialog as a Plugin.
export { ExtensionScope } from '@core/plugin/enums/extension-scope.enum';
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
export { SiteIconSource } from '@core/enums/site-icon-source.enum';
export { SiteIconChoice } from '@core/theme/site-icon/site-icon-choice';
export { SiteIcon } from '@core/theme/site-icon/site-icon';
export { ApiVersionUtils } from '@core/api-version';
export { LocalizationUtils } from '@core/localization';
export type { INormalizeLocaleOptions } from '@core/interfaces/normalize-locale-options.interface';
export type { IResolveAnyStringOptions } from '@core/interfaces/resolve-any-string-options.interface';
export { CollectionUtils } from '@core/utils/collection-utils';
export type { ICollectionListPathOptions } from '@core/collections/interfaces/collection-list-path-options.interface';
export { HookEventUtils } from '@core/hook-events';
// CollectionHookPhase is an Enum CLASS — a VALUE export, or plugins cannot reach `.BEFORE_CREATE` and
// are forced back to raw strings. Only the events interface is type-only.
export { CollectionHookPhase } from '@core/enums/collection-hook-phase.enum';
export type { ICollectionHookEvents } from '@core/collections/interfaces/collection-hook-events.interface';
export { PaginationUtils } from '@core/pagination';
export type { IPaginationInput } from '@core/interfaces/pagination-input.interface';
export type { IPaginationMeta } from '@core/interfaces/pagination-meta.interface';
export { RelationUtils } from '@core/relations';
export { ShortcodeUtils } from '@core/shortcodes';
export type { IRenderShortcodesPayload } from '@core/interfaces/render-shortcodes-payload.interface';
export type { IRenderShortcodesResponse } from '@core/interfaces/render-shortcodes-response.interface';
export type { IShortcodeCatalogItem } from '@core/interfaces/shortcode-catalog-item.interface';
export type { IShortcodeCatalogResponse } from '@core/interfaces/shortcode-catalog-response.interface';
export { RuntimeBridge } from '@core/runtime-bridge';
export type { IFrontendRuntimeMetadata } from '@core/interfaces/frontend-runtime-metadata.interface';
export type { IPluginManifestInput } from '@core/plugin/interfaces/plugin-manifest-input.interface';
export type { IThemeManifestInput } from '@core/theme/interfaces/theme-manifest-input.interface';
export { PluginHealthResponseBuilder } from '@core/plugin/plugin-health-response-builder';
export type { IPluginHealthBuildOptions } from '@core/plugin/interfaces/plugin-health-build-options.interface';
export type { IPluginHealthIdentity } from '@core/plugin/interfaces/plugin-health-identity.interface';
export type { IPluginHealthResponse } from '@core/plugin/interfaces/plugin-health-response.interface';
export { LoadedPluginHydration } from '@core/plugin/services/runtime/loaded-plugin-hydration';
export { PluginRegistryHealth } from '@core/plugin/services/enums/plugin-registry-health.enum';
export { PluginHeldReason } from '@core/plugin/services/enums/plugin-held-reason.enum';
export { PluginConsentSummary } from '@core/plugin/consent/plugin-consent-summary';
export { PluginHealthBucket } from '@core/plugin/services/enums/plugin-health-bucket.enum';
export { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
export { PluginProcessHost } from '@core/plugin/host/runtime/enums/plugin-process-host.enum';
export { ThemeState } from '@core/theme/enums/theme-state.enum';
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
export { AssistantVocabularyRole } from '@core/services/enums/assistant-vocabulary-role.enum';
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
export { PluginFrontendLayoutRegistrar, ThemeFrontendLayoutRegistrar } from '@core/layout';
export type { IRegisteredWidgetDefinition, IWidgetDefinitionInput, IWidgetSettingsRenderInput, IWidgetStyle } from '@core/widget';
// VALUE export: `IWidgetStyle.visibility` is typed as this Enum, so plugins need its MEMBERS.
export { WidgetViewport } from '@core/widget';
export type { IPluginFrontendLayoutRegistrarOptions, IPluginFrontendLayoutRegistration, IThemeFrontendLayoutRegistrarOptions, IThemeFrontendLayoutRegistration } from '@core/layout';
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
export type { IIntegrationTypeDefinition } from '@core/integrations/interfaces/integration-type-definition.interface';
export type { IIntegrationProviderDefinition } from '@core/integrations/interfaces/integration-provider-definition.interface';
export type { IIntegrationConfigField } from '@core/integrations/interfaces/integration-config-field.interface';
export type { IPluginApiResolver } from '@core/plugin/interfaces/plugin-api-resolver.interface';

// ── Interactive Canvas (visual editor primitives) ─────────────────────────────
export { InteractiveCanvas } from '@core/interactive-canvas/view/interactive-canvas-context.client';
export { LiveBlocks } from '@core/live-blocks';
export { LocalizedField } from '@core/view/localized-field.client';
export { PublicSettings } from '@core/public-settings';

// ── Backup enums (browser-safe: pure reactor `Enum` value objects, no fs/express) ─────────────
// The backup SERVICES stay server-only, but the admin UI needs these section/group/kind values at
// runtime (they were plain string-union TYPES before, so they used to erase at the boundary).
export { BackupSectionKey } from '@core/management/enums/backup-section-key.enum';
export { BackupCatalogRootKind } from '@core/management/enums/backup-catalog-root-kind.enum';
export { BackupCatalogGroupKey } from '@core/management/enums/backup-catalog-group-key.enum';

// ── Shared UI/runtime enums (browser-safe reactor `Enum` value objects) ───────
export { ClientType } from '@core/enums/client-type.enum';
export { UiScope } from '@core/enums/ui-scope.enum';
export { AdminScope } from '@core/enums/admin-scope.enum';
export { ThemeMode } from '@core/enums/theme-mode.enum';
export { DashboardWidgetSize } from '@core/enums/dashboard-widget-size.enum';
export type { IDashboardWidgetManifest } from '@core/interfaces/dashboard-widget-manifest.interface';

// Browser-safe: these carry only labels and identity, and depend on nothing but the Enum base.
export { AcmeDirectory } from '@core/certificates/acme/enums/acme-directory.enum';
// The wizard's driver list and phase. Both are plain `Enum` values with no server reach, and the
// admin needs them to render the first-run screen before any of the server-only code could load.
export { DatabaseDriverChoice } from '@core/security/enums/database-driver-choice.enum';
export { SetupPhase } from '@core/tenant/enums/setup-phase.enum';
export { RoleScope } from '@core/tenant/enums/role-scope.enum';
export { CertificateSource } from '@core/enums/certificate-source.enum';
export { CertificateState } from '@core/enums/certificate-state.enum';export { LayoutTargetKind } from '@core/layout/enums/layout-target-kind.enum';
export { LayoutResolutionSource } from '@core/layout/enums/layout-resolution-source.enum';
export { LayoutResolutionStatus } from '@core/layout/enums/layout-resolution-status.enum';
export { LayoutDiagnosticSeverity } from '@core/layout/enums/layout-diagnostic-severity.enum';
export { LayoutDiagnosticCode } from '@core/layout/enums/layout-diagnostic-code.enum';
export { PluginHealthStatus } from '@core/enums/plugin-health-status.enum';
export { MeasurementSystem } from '@core/enums/measurement-system.enum';
export { TimeFormat } from '@core/enums/time-format.enum';
export { FieldPosition } from '@core/enums/field-position.enum';
export { EntityParseMode } from '@core/enums/entity-parse-mode.enum';
export { ThemeSettingType } from '@core/enums/theme-setting-type.enum';
export { ThemeConfigFieldType } from '@core/enums/theme-config-field-type.enum';
export { CodeLanguage } from '@core/enums/code-language.enum';
export { ConditionOperator } from '@core/enums/condition-operator.enum';
export { FieldWidth } from '@core/enums/field-width.enum';
export { FieldLevel } from '@core/enums/field-level.enum';
export { CollectionKind } from '@core/enums/collection-kind.enum';

// Enum classes plugins need to name (they were unreachable, forcing raw-string arguments).
export { ExtensionKind } from '@core/plugin/enums/extension-kind.enum';
// Owned by @fromcode119/scheduler (core depends on it, never the reverse). Re-exported so plugins
// keep importing it from the SDK — two copies meant `task.type === ScheduleType.CRON` was always false.
export { ScheduleType } from '@fromcode119/scheduler/enums/schedule-type.enum';
export { FilterKind } from '@core/data-sources/enums/filter-kind.enum';
export { DatasourceLayout } from '@core/data-sources/enums/datasource-layout.enum';
export { IntegrationConfigFieldType } from '@core/integrations/enums/integration-config-field-type.enum';
// Duplicated in the frontend/admin before this — one class, or a cross-package `===` is always false.
export { InjectionTarget } from '@core/enums/injection-target.enum';
export { SnapshotType } from '@core/management/enums/snapshot-type.enum';
// One owner: the frontend reads it from the `locale_url_strategy` setting and the admin WRITES that
// setting — two classes meant the admin's PATH could never equal the frontend's PATH.
export { LocaleUrlStrategy } from '@core/enums/locale-url-strategy.enum';
export { TwoFactorMethod } from '@core/enums/two-factor-method.enum';
export { TenantImportIdMode } from '@core/tenant/provisioning/enums/tenant-import-id-mode.enum';
export { TenantImportIdBasis } from '@core/tenant/provisioning/enums/tenant-import-id-basis.enum';
export { DeployMode } from '@core/management/enums/deploy-mode.enum';
export { FrameworkPageRecipe } from '@core/constants/framework-page-recipe.constants';
export type { IEdgeStopRecord } from '@core/security/edge/interfaces/edge-stop-record.interface';
export type { IEdgeRecord } from '@core/security/edge/identity/interfaces/edge-record.interface';
