// Everything browser-safe, then what only the server may load.
export * from '@core/client';

// Core Classes (Server-only)
export { ApiAccessGate } from '@core/plugin/context/api-access-gate';
export { PluginSignInLink } from '@core/plugin/context/plugin-sign-in-link';
export { EventDeliveryLedger } from '@core/plugin/events/event-delivery-ledger';
export { EventListenerRegistry } from '@core/plugin/events/event-listener-registry';
export { EventIdempotency } from '@core/plugin/events/event-idempotency';
export { EventContractRegistry } from '@core/plugin/events/event-contract-registry';
export { CapabilityProviderRegistry } from '@core/plugin/capabilities/capability-provider-registry';
export { PluginManager } from '@core/plugin/plugin-manager';
export { ThemeManager } from '@core/theme/theme-manager';
export { ThemeScaffold } from '@core/theme/scaffold/theme-scaffold';
export { ThemeRequirements } from '@core/theme/theme-requirements';
export { StorefrontContentSecurityPolicy } from '@core/theme/storefront-content-security-policy';
export { ThemeDefaultPageContractOverrideLoader } from '@core/theme/theme-default-page-contract-override-loader';
export { AppearanceManager } from '@core/appearance/appearance-manager';
export { AppearanceInstallerService } from '@core/appearance/appearance-installer-service';
export { CoreExtensionManager } from '@core/extensions/extension-manager';
export { McpRegistryProvider } from '@core/mcp/mcp-registry-provider';
export { CollectionWriteBridge } from '@core/plugin/collection-write-bridge';
export { MediaIngestBridge } from '@core/plugin/media-ingest-bridge';
export { RateLimiter } from '@core/security/rate-limiter';
export { PluginDatabaseQuota } from '@core/security/plugin-database-quota';
export { SchemaManager } from '@core/database/schema-manager';
export { EntitySchemaPlanService } from '@core/database/entity-schema-plan-service';
export { MigrationManager } from '@core/database/migration-manager';
export { EmailGateway } from '@core/integrations/providers/email-gateway';
export { EmailTemplateRegistry } from '@core/email/email-template-registry';
export { JournalRetentionService } from '@core/database/journal-retention-service';
export { PersonalDataErasureService } from '@core/plugin/services/people/personal-data-erasure-service';
export { AppliedErasureStore } from '@core/plugin/services/people/replay/applied-erasure-store';
export { AccountRemoval } from '@core/plugin/services/people/account-removal';
export { AccountRemovalError } from '@core/plugin/services/people/account-removal-error';
export { ErasureBackfill } from '@core/plugin/services/people/replay/erasure-backfill';
export { ErasureLedger } from '@core/plugin/services/people/replay/erasure-ledger';
export { ErasureReplayService } from '@core/plugin/services/people/replay/erasure-replay-service';
export { PersonFieldService } from '@core/plugin/services/people/fields/person-field-service';
export { PersonFieldValue } from '@core/plugin/services/people/fields/person-field-value';
export { PersonFieldValueError } from '@core/plugin/services/people/fields/person-field-value-error';
export { JournalRetentionTargets } from '@core/database/journal-retention-target';
export { Seeder } from '@core/database/seeder';
export { HookManager } from '@core/hooks/hook-manager';
export { HookAdapterFactory } from '@core/hooks/hook-adapter-factory';
export { ProcessSignals } from '@core/signals/process-signals';
export { RedisProcessSignalTransport } from '@core/signals/redis-process-signal-transport';
export { ApiWorkers } from '@core/cluster/api-workers';
export { RedisWindowCounter } from '@core/security/redis-window-counter';
export { AccountSecurityRows } from '@core/security/account-security-rows';
export { I18nManager } from '@core/i18n/i18n-manager';
export { WebSocketManager } from '@core/realtime/web-socket-manager';
export { RealtimeRoomTokens } from '@core/realtime/realtime-room-tokens';
export { PushDelivery } from '@core/push/push-delivery';
export { PushSenderKeys } from '@core/push/push-sender-keys';
export { PushSubscriptionStore } from '@core/push/push-subscription-store';
export { ExpoPushTransport } from '@core/push/expo-push-transport';
export { ChannelConsentStore } from '@core/notifications/channel-consent-store';
export { PersonNotifier } from '@core/notifications/person-notifier';
export { PhoneNumber } from '@core/notifications/phone-number';
export { StorefrontNoticeTokens } from '@core/storefront-notice/storefront-notice-tokens';

// Capability Registry

// ── Logging ─────────────────────────────────────────────────────────────────
export { MediaFileRemoval } from '@core/media/media-file-removal';
export { MediaOverlayStore } from '@core/media/media-overlay-store';
export { MediaSignedTokens } from '@core/media/media-signed-tokens';
export { MediaSignedAddress } from '@core/plugin/context/media-signed-address';
export { PrivateStorageDriverFactory } from '@core/integrations/providers/private-storage-driver-factory';
export { FileGrantRepository } from '@core/files/file-grant-repository';
export { FileActivityRepository } from '@core/files/file-activity-repository';
export { FileActivityService } from '@core/files/file-activity-service';
export { GrantTokenService } from '@core/security/grant-token-service';
export { FileShareAccessService } from '@core/files/file-share-access-service';

// ── Constants ────────────────────────────────────────────────────────────────
export { RequestSurfaceUtils } from '@core/utils/request-surface-utils';
export { PlatformHandoffReturnUtils } from '@core/utils/platform-handoff-return-utils';
export { RequestSurfaceOriginUtils } from '@core/utils/request-surface-origin-utils';

// ── Utility Classes ───────────────────────────────────────────────────────────
export { ContentPreviewAccessUtils } from '@core/utils/content-preview-access-utils';
export { PermissionGrants } from '@core/utils/permission-grants';
export { PermissionNames } from '@core/utils/permission-names';
export { CollectionLabelUtils } from '@core/collections/collection-label-utils';
export { FrameworkPermissions } from '@core/constants/framework-permissions.constants';
export { IBrowserCookieOptions } from '@core/clients';
export { ApplicationDomainSettingsUtils } from '@core/utils/application-domain-settings-utils';
// CollectionHookPhase is an Enum CLASS — a VALUE export, or plugins cannot reach `.BEFORE_CREATE` and
// are forced back to raw strings. Only the events interface is type-only.
export { BasePluginRouter } from '@core/base/base-plugin-router';
export { ManifestNormalizer } from '@core/manifest-normalizer';
export { PluginHealthRouteHandler } from '@core/plugin/plugin-health-route-handler';

// ── Shared Utilities ──────────────────────────────────────────────────────────
export * from '@core/utils';
export { EnvConfig } from '@core/config/env';
export { SafeArchive } from '@core/security/safe-archive';
export { MediaPathUtils } from '@core/security/media-path-utils';
export { SystemSettingsExposureUtils } from '@core/security/system-settings-exposure-utils';
export { SystemSettingRegistry } from '@core/settings/system-setting-registry';
export { SettingChangeInvalidators } from '@core/settings/setting-change-invalidators';
export { BootstrapSecretsService } from '@core/security/bootstrap-secrets-service';
export { DatabaseConnectionFileService } from '@core/security/database-connection-file-service';
export { SetupDatabaseService } from '@core/security/setup-database-service';
export { SetupMode } from '@core/tenant/setup-mode';
export { PlatformSettingScopeError } from '@core/settings/platform-setting-scope-error';
export { NetworkAddressUtils } from '@core/security/network-address-utils';
export { ResponseCompressionPolicy } from '@core/security/response-compression-policy';
export { GeoIpLookup } from '@core/geo/geo-ip-lookup';
export { GeoDatabaseUpdater } from '@core/geo/geo-database-updater';
export { GeoDatabaseSource } from '@core/geo/geo-database-source';
export { GeoDatabaseStore } from '@core/geo/geo-database-store';
export { NetworkEdgeProviderRegistry } from '@core/security/providers/network-edge-provider-registry';
export { CloudflareEdgeProvider } from '@core/security/providers/cloudflare/cloudflare-edge-provider';
export { OutboundUrlSecurityPolicy } from '@core/security/outbound-url-security-policy';
export { ProjectPaths } from '@core/config/paths';

// Integrations
export { IntegrationManager } from '@core/integrations/integration-manager';
export { IntegrationRegistry } from '@core/integrations/integration-registry';
export { SsoProviderUtils } from '@core/integrations/providers/sso-provider-utils';
export { NpmCacheDirectory } from '@core/plugin/services/installation/npm-cache-directory';
export { SecretService } from '@core/security/secret-service';
export { SecretService as IntegrationSecretService } from '@core/security/secret-service';
export { SigningSecretService } from '@core/security/signing-secret-service';
// The global preferences page is served by the api package, which needs to mint and verify the token
// and therefore needs a meta store to derive the key from.
export { EmailPreferencesTokenService } from '@core/email/email-preferences-token-service';
export { FrameworkEmailSender } from '@core/email/framework-email-sender';
export { FrameworkEmailSenderService } from '@core/email/framework-email-sender-service';
export { EmailLogoUrl } from '@core/email/email-logo-url';
export { EmailCategoryAvailability } from '@core/email/email-category-availability';
export { MediaPickerAsset } from '@core/utils/media-picker-asset';
export { SiteIconResolver } from '@core/theme/site-icon/site-icon-resolver';
export { MetaContextProxy } from '@core/plugin/context/meta';

// Context
export { RequestContextUtils } from '@core/context/request-context';
export { TenantRecord } from '@core/tenant/tenant-record';
export { TenantHostRole } from '@core/tenant/tenant-host-role';
export { TenantKind } from '@core/tenant/tenant-kind';
export { TenantResolutionRefusal } from '@core/tenant/tenant-resolution-refusal';
export { TenantKindPreset } from '@core/tenant/provisioning/tenant-kind-preset';
export { TenantKindPresets } from '@core/tenant/provisioning/tenant-kind-presets';
export { AppearanceWorkspaceDeclarationReader } from '@core/appearance/appearance-workspace-declaration-reader';
export { GatewayTarget } from '@core/tenant/gateway-target';
export { TenantRoute } from '@core/tenant/tenant-route';
export { WorkspaceConsoleAddresses } from '@core/tenant/workspace-console-addresses';
export { TenantRouteMap } from '@core/tenant/tenant-route-map';
export { ExtensionShortPaths } from '@core/tenant/extension-short-paths';
export { EdgeProtection } from '@core/security/edge/edge-protection';
export { EdgeStop } from '@core/security/edge/edge-stop';
export { EdgeRuleSnapshot } from '@core/security/edge/edge-rule-snapshot';
export { EdgeStopStore } from '@core/security/edge/edge-stop-store';
export { EdgeAlerts } from '@core/security/edge/edge-alerts';
export { FrameworkAlertCatalog } from '@core/email/framework-alert-catalog';
export { EdgeX509 } from '@core/security/edge/identity/edge-x509';
export { EdgeCertificateAuthority } from '@core/security/edge/identity/edge-certificate-authority';
export { EdgeEnrollmentService } from '@core/security/edge/identity/edge-enrollment-service';
export { EdgeIdentityPolicy } from '@core/security/edge/identity/edge-identity-policy';
export { EdgeIdentity } from '@core/security/edge/identity/edge-identity';
export { EdgeControlEndpoint } from '@core/security/edge/identity/edge-control-endpoint';
export { EdgeControlPaths } from '@core/security/edge/identity/edge-control-paths';
export { EdgeProtectionReader } from '@core/security/edge/edge-protection-reader';
export { EdgeSiteRules } from '@core/security/edge/edge-site-rules';
export { HostPermission } from '@core/tenant/host-permission';
export { CertificateBundle } from '@core/certificates/certificate-bundle';
export { CertificateBundleEntry } from '@core/certificates/certificate-bundle-entry';
export { CertificateBundleSnapshot } from '@core/certificates/certificate-bundle-snapshot';
export { CertificateMaterial } from '@core/certificates/certificate-material';
export { CertificateRecord } from '@core/certificates/certificate-record';
export { WildcardHostCoverage } from '@core/certificates/wildcard-host-coverage';
export { CertificateStoreService } from '@core/certificates/certificate-store-service';
export { ApiOutcomeCounter } from '@core/monitoring/api-outcome-counter';
export { MonitoringIncidentStore } from '@core/monitoring/monitoring-incident-store';
export { MonitoringProviderFactory } from '@core/monitoring/monitoring-provider-factory';
export { PlatformMonitorTask } from '@core/monitoring/platform-monitor-task';
export { UsageReportService } from '@core/usage-report/usage-report-service';
export { AcmeAccountStore } from '@core/certificates/acme/acme-account-store';
export { AcmeChallengeStore } from '@core/certificates/acme/acme-challenge-store';
export { AcmeSettings } from '@core/certificates/acme/acme-settings';
export { CertificateIssuanceService } from '@core/certificates/acme/certificate-issuance-service';
export { CertificateIssuanceTask } from '@core/certificates/acme/certificate-issuance-task';
export { DnsPreflight } from '@core/certificates/acme/dns-preflight';
export { AcmeClientAdapter } from '@core/certificates/acme/acme-client-adapter';
export { AcmeCloudflareTokenStore } from '@core/certificates/acme/dns/acme-cloudflare-token-store';
export { AcmeDnsTokenResolution } from '@core/certificates/acme/dns/acme-dns-token-resolution';
export { AcmeDnsTokenResolver } from '@core/certificates/acme/dns/acme-dns-token-resolver';
export { CloudflareDnsProvider } from '@core/certificates/acme/providers/cloudflare/cloudflare-dns-provider';
export { CloudflareChallengeRecord } from '@core/certificates/acme/providers/cloudflare/cloudflare-challenge-record';
export { CloudflareZonePreflight } from '@core/certificates/acme/dns/cloudflare-zone-preflight';
export { PlatformAddressCandidate } from '@core/certificates/acme/platform-address-candidate';
export { PlatformAddressDetection } from '@core/certificates/acme/platform-address-detection';
export { DnsPreflightResult } from '@core/certificates/acme/dns-preflight-result';
export { CertificateValidationError } from '@core/certificates/certificate-validation-error';
export { CertificateAutomationUnavailableError } from '@core/certificates/certificate-automation-unavailable-error';
export { TenantMembership } from '@core/tenant/tenant-membership';
export { TenantAccess } from '@core/tenant/tenant-access';
export { TenantMembershipService } from '@core/tenant/tenant-membership-service';
export { RoleCatalog } from '@core/tenant/role-catalog';
export { SitePreviewGrant } from '@core/tenant/preview/site-preview-grant';
export { SitePreviewGrantService } from '@core/tenant/preview/site-preview-grant-service';
export { DatabaseRoleGuard } from '@core/tenant/database-role-guard';
export { StorefrontPagesCollection } from '@core/services/default-page-contract/storefront-pages-collection';
export { DatabaseRoleBootstrapService } from '@core/database/database-role-bootstrap-service';
export { AppRoleGrantService } from '@core/database/app-role-grant-service';
export { PlatformOwnershipService } from '@core/tenant/platform-ownership-service';
export { PlatformOwnershipError } from '@core/tenant/platform-ownership-error';
export { TenantResolverService } from '@core/tenant/tenant-resolver-service';
export { TenantEnvironmentGate } from '@core/tenant/tenant-environment-gate';
export { StandaloneSitePolicy } from '@core/tenant/standalone-site-policy';
export { NonProductionRefusal } from '@core/tenant/non-production-refusal';
export { TenantMode } from '@core/tenant/tenant-mode';
export { IntegrationTenantAccess } from '@core/integrations/integration-tenant-access';
export { SiteLocaleAccess } from '@core/i18n/site-locale-access';
export { SiteClockAccess } from '@core/i18n/site-clock-access';
export { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';
export { PluginConsentRequiredError } from '@core/plugin/consent/plugin-consent-required-error';
export { PluginConsentSet } from '@core/plugin/consent/plugin-consent-set';
export { PluginNetworkDeclaration } from '@core/plugin/consent/plugin-network-declaration';
export { PluginTenantStateService } from '@core/plugin/tenant/plugin-tenant-state-service';
export { PluginOwners } from '@core/plugin/tenant/plugin-owners';
export { SitePluginResponseRules } from '@core/plugin/host/site-plugin-response-rules';
export { TenantPluginInstaller } from '@core/plugin/tenant/tenant-plugin-installer';
export { TenantPluginRefusal } from '@core/plugin/tenant/tenant-plugin-refusal';
export { TenantPluginPackagePolicy } from '@core/plugin/tenant/tenant-plugin-package-policy';
export { TenantPluginQuota } from '@core/plugin/tenant/tenant-plugin-quota';
export { TenantThemeAccess } from '@core/theme/tenant-theme-access';
export { TenantThemeChoice } from '@core/theme/tenant-theme-choice';
export { TenantThemeStateService } from '@core/theme/tenant-theme-state-service';
export { SiteMarketplaceUrl } from '@core/marketplace/site-marketplace-url';
export { SiteBaseUrl } from '@core/tenant/site-base-url';
export { SiteContentRevision } from '@core/tenant/site-content-revision';
export { RequestServerTiming } from '@core/context/request-server-timing';
export { ApiResponseCache } from '@core/plugin/context/api-response-cache';
export { PluginPlatformRoute } from '@core/plugin/context/plugin-platform-route';
export { PluginOpenRoutes } from '@core/plugin/context/plugin-open-routes';
export { PluginPlatformSettings } from '@core/plugin/platform/plugin-platform-settings';
export { CatalogContributionScope } from '@core/marketplace/catalog-contribution-scope';
export { TenantIdentity } from '@core/tenant/provisioning/tenant-identity';
export { WorkspaceSale } from '@core/tenant/workspace-sale';
export { WorkspacePlanGrants } from '@core/tenant/workspace-plan-grants';
export { WorkspaceConsoleHandoff } from '@core/tenant/workspace-console-handoff';
export { TenantImportIdentity } from '@core/tenant/provisioning/tenant-import-identity';
export { TenantRegistryService } from '@core/tenant/provisioning/tenant-registry-service';
export { AccountScope } from '@core/tenant/accounts/account-scope';
export { AccountDirectory } from '@core/tenant/accounts/account-directory';
export { CircleAdmin } from '@core/tenant/circles/circle-admin';
export { CircleAdminService } from '@core/tenant/circles/circle-admin-service';
export { ConsoleRoles } from '@core/tenant/console-roles';
export { SiteCircle } from '@core/tenant/circles/site-circle';
export { CircleHandoff } from '@core/tenant/circles/sign-in/circle-handoff';
export { CircleHandoffService } from '@core/tenant/circles/sign-in/circle-handoff-service';
export { CircleSession } from '@core/tenant/circles/sign-in/circle-session';
export { CircleSessionService } from '@core/tenant/circles/sign-in/circle-session-service';
export { CircleSignIn } from '@core/tenant/circles/sign-in/circle-sign-in';
export { CircleSignInDirectory } from '@core/tenant/circles/sign-in/circle-sign-in-directory';
export { CircleSignInSettings } from '@core/tenant/circles/sign-in/circle-sign-in-settings';
export { SitePreviewToken as SecretToken } from '@core/tenant/preview/site-preview-token';
export { SiteCircleError } from '@core/tenant/circles/site-circle-error';
export { SiteCircleService } from '@core/tenant/circles/site-circle-service';
export { TenantTableCatalog } from '@core/tenant/provisioning/tenant-table-catalog';
export { TenantTableDescriptor } from '@core/tenant/provisioning/tenant-table-descriptor';
export { TenantArchiveSource } from '@core/tenant/provisioning/tenant-archive-source';
export { TenantArchiveWriter } from '@core/tenant/provisioning/tenant-archive-writer';
export { TenantArchiveReader } from '@core/tenant/provisioning/tenant-archive-reader';
export { TenantArchiveManifest } from '@core/tenant/provisioning/tenant-archive-manifest';
export { TenantArchiveLayout } from '@core/tenant/provisioning/tenant-archive-layout';
export { TenantImportPlanner } from '@core/tenant/provisioning/tenant-import-planner';
export { TenantImportPlan } from '@core/tenant/provisioning/tenant-import-plan';
export { StandaloneImportExecutor } from '@core/tenant/provisioning/standalone-import-executor';
export { TenantImportExecutor } from '@core/tenant/provisioning/tenant-import-executor';
export { TenantImportResult } from '@core/tenant/provisioning/tenant-import-result';
export { TenantEraser } from '@core/tenant/provisioning/tenant-eraser';
export { TenantAdoptionService } from '@core/tenant/provisioning/tenant-adoption-service';
export { TenantColumnPreparer } from '@core/tenant/provisioning/tenant-column-preparer';
export { PluginHostRegistry } from '@core/plugin/host/plugin-host-registry';
export { TenantBespokePolicies } from '@core/database/tenant-bespoke-policies';
export { PluginHost } from '@core/plugin/host/plugin-host';
export { PluginIsolationSettings } from '@core/plugin/host/plugin-isolation-settings';

// Plugin Services (Server-only)
export { DiscoveryService } from '@core/plugin/services/installation/discovery-service';
// Package LAYOUT is metadata about an extension's build output, not client code. Exported from the
// SERVER barrel because the builder and the build configs need it in Node: reaching it through
// `core/client` drags React components (and their decorators) into tsx-run tooling, which killed
// `sync:versions` with "Cannot read properties of undefined (reading 'value')".
export { PluginPackageLayout } from '@core/plugin/plugin-package-layout';
export { IntegrityService } from '@core/security/integrity-service';
export { DependencyInstaller } from '@core/plugin/services/installation/dependency-installer';
export { PluginDependencyInstallerService } from '@core/plugin/services/installation/plugin-dependency-installer-service';
export { PluginStateService } from '@core/plugin/services/runtime/plugin-state-service';
export { MarketplaceCatalogService } from '@core/marketplace/marketplace-catalog-service';
export { RuntimeService } from '@core/plugin/services/runtime/runtime-service';
export { LifecycleService } from '@core/plugin/services/runtime/lifecycle-service';
export { MiddlewareManager } from '@core/plugin/services/runtime/middleware-manager';
export { AdminMetadataService } from '@core/plugin/services/admin/admin-metadata-service';
export { AdminSchemaLocalizer } from '@core/plugin/services/admin/admin-schema-localizer';
export { PluginHealthReportService } from '@core/plugin/services/health/plugin-health-report-service';
export { PluginInstalledVersionService } from '@core/plugin/services/health/plugin-installed-version-service';

// Security (Server-only)
export { AuditManager } from '@core/security/audit-manager';
export { SecurityMonitor } from '@core/security/security-monitor';
export { PluginPermissionsService } from '@core/security/plugin-permissions-service';
export { PluginSignatureService } from '@core/security/plugin-signature-service';

// Management (Server-only)
export { PlatformSettingsService } from '@core/management/platform-settings-service';
export { DeployCapacity } from '@core/management/deploy-capacity';
export { ApplicationRestartService } from '@core/management/application-restart-service';
export { FrontendSsrStatusService } from '@core/management/frontend-ssr-status-service';
export { StorefrontRendererRefreshService } from '@core/management/storefront-renderer-refresh-service';
export { ApplicationRestartOutcome } from '@core/management/application-restart-outcome';
export { BackupService } from '@core/management/backup-service';
export { BackupKeepFile } from '@core/management/backup-keep-file';
export { BackupKeepValues } from '@core/management/backup-keep-values';
export { BackupKeepReceipt } from '@core/management/backup-keep-receipt';
export { HostResourceService } from '@core/management/host-resource-service';
export { AttentionItem } from '@core/services/attention/attention-item';
export { RecentEditsService } from '@core/services/recent-edits/recent-edits-service';
export { InstallationChecklistService } from '@core/services/installation/installation-checklist-service';
export { AttentionResolutionService } from '@core/services/attention/attention-resolution-service';
export { PluginAttentionRegistryService } from '@core/services/attention/plugin-attention-registry-service';
export { BackupImportService } from '@core/management/backup-import-service';
export { ArchiveUploadSessionService } from '@core/management/archive-upload-session-service';
export { ProcessScratchDirectory } from '@core/management/process-scratch-directory';
export { BackupCatalogService } from '@core/management/backup-catalog-service';
export { BackupRestoreGuardService } from '@core/management/backup-restore-guard-service';
export { SiteTransferBundleService } from '@core/management/site-transfer-bundle-service';
export { ManifestValidator } from '@core/management/manifest-validator';
export { PluginManifestSchema } from '@core/management/plugin-manifest-schema';
export { RegistryPluginSchema } from '@core/management/registry-plugin-schema';
export { RegistryManifestSchema } from '@core/management/registry-manifest-schema';
export { MigrationCoordinator } from '@core/management/migration-coordinator';
export { HotReloadService } from '@core/management/hot-reload-service';
export { SystemUpdateService } from '@core/management/system-update-service';
export { SelfUpdatePlanner } from '@core/management/self-update-planner';
export { FrameworkReleaseSource } from '@core/management/framework-release-source';
export { DeploymentKind } from '@core/management/deployment-kind';
export { AutomaticUpdatePolicy } from '@core/management/automatic-update-policy';

// Base Classes for Plugin Development
export { BaseRepository, BaseService, BaseController } from '@core/base';
export { BaseRouter } from '@core/base/base-router';
export { AsyncRouteGuard } from '@core/base/async-route-guard';
export { EntityMetadataService } from '@core/services/entity-metadata-service';
// VALUE export: `IWidgetStyle.visibility` is typed as this Enum, so plugins need its MEMBERS.

// Enum classes plugins need to name (they were unreachable, forcing raw-string arguments).
// Owned by @fromcode119/scheduler (core depends on it, never the reverse). Re-exported so plugins
// keep importing it from the SDK — two copies meant `task.type === ScheduleType.CRON` was always false.

// SERVER-only core services. `CoreServices` hands these out through `ServerServiceRegistry` instead of
// importing them, so the page-contract / seeding / collection-write modules never enter a browser
// bundle — see ServerServiceRegistry. `ServerCoreServices.register()` is called explicitly at API boot;
// it is deliberately NOT a barrel side effect, which tree-shaking makes unreliable.
export { ServerCoreServices } from '@core/services/server-core-services';
export { SystemRedirectService } from '@core/services/system-redirect-service';
export { ServerServiceRegistry } from '@core/services/server-service-registry';
export { ServerServiceKey } from '@core/services/server-service-key';

export { AssistantVocabularyRegistryService } from '@core/services/assistant-vocabulary-registry-service';
