import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseFactory } from '@fromcode119/database';
import { MigrationManager } from '@core/database/migration-manager';
import { MigrationLoader } from '@core/database/migrations';
import { MigrationConsolidationGuard } from '@core/database/migration-consolidation-guard';
import { InitialFrameworkMigration } from '@core/database/migrations/001_core_initial_schema';
import { PeopleIdentityMigration } from '@core/database/migrations/009_people_identity_schema';
import { SystemDeliveryRecordsMigration } from '@core/database/migrations/011_system_delivery_records';
import { FileSharesAndGrantsMigration } from '@core/database/migrations/015_file_shares_and_grants';
import { MultiSitePlatformMigration } from '@core/database/migrations/019_multi_site_platform';
import { SourcesMigration } from '@core/database/migrations/031_sources';
import { SiteLifecycleMigration } from '@core/database/migrations/039_site_lifecycle';
import { CertificatesMigration } from '@core/database/migrations/040_certificates';
import { SiteOwnedDataMigration } from '@core/database/migrations/045_site_owned_data';
import { SourcesTableOnSqliteMigration } from '@core/database/migrations/053_sources_table_on_sqlite';
import { TimestampsCarryTheirZoneMigration } from '@core/database/migrations/054_timestamps_carry_their_zone';
import { ReadOnlyInspectorRoleMigration } from '@core/database/migrations/055_read_only_inspector_role';
import { SiteRolesMigration } from '@core/database/migrations/056_site_roles';
import { SignedTenantBindingMigration } from '@core/database/migrations/057_signed_tenant_binding';
import { PushSubscriptionsMigration } from '@core/database/migrations/058_push_subscriptions';
import { ChannelConsentsMigration } from '@core/database/migrations/059_channel_consents';
import { SourcesNamespaceMigration } from '@core/database/migrations/060_sources_namespace';
import { SourcesPublishToSiteMigration } from '@core/database/migrations/061_sources_publish_to_site';
import { RecordVersionsLookupMigration } from '@core/database/migrations/062_record_versions_lookup';
import { SchedulerRunsMigration } from '@core/database/migrations/063_scheduler_runs';
import { PluginSlugFollowsRenamesMigration } from '@core/database/migrations/064_plugin_slug_follows_renames';
import { PluginPlatformPartsMigration } from '@core/database/migrations/065_plugin_platform_parts';
import { PluginPlatformHandoffsMigration } from '@core/database/migrations/066_plugin_platform_handoffs';
import { SiteConsolePathMigration } from '@core/database/migrations/067_site_console_path';
import { PersonFieldsMigration } from '@core/database/migrations/068_person_fields';
import { StoredApiAddressesWithoutVersionMigration } from '@core/database/migrations/069_stored_api_addresses_without_version';
import { EventDeliveriesMigration } from '@core/database/migrations/070_event_deliveries';
import { EventDedupeMigration } from '@core/database/migrations/071_event_dedupe';
import { SourcesRequiredCoreMigration } from '@core/database/migrations/072_sources_required_core';
import { EdgeStopsMigration } from '@core/database/migrations/073_edge_stops';
import { EdgeIdentityMigration } from '@core/database/migrations/074_edge_identity';
import { EmailLogMigration } from '@core/database/migrations/075_email_log';
import { EdgeStopAlertedMigration } from '@core/database/migrations/076_edge_stop_alerted';
import { AppliedErasuresMigration } from '@core/database/migrations/077_applied_erasures';
import { AccountSecondFactorOnPlatformMigration } from '@core/database/migrations/078_account_second_factor_on_platform';
import { SiteCirclesMigration } from '@core/database/migrations/079_site_circles';
import { AccountScopesMigration } from '@core/database/migrations/080_account_scopes';
import { MasterAdminsMigration } from '@core/database/migrations/081_master_admins';
import { CircleAdminsMigration } from '@core/database/migrations/082_circle_admins';
import { CircleSignInMigration } from '@core/database/migrations/083_circle_sign_in';
import { MediaFoldersTenantColumnMigration } from '@core/database/migrations/084_media_folders_tenant_column';
import { SiteReferencesFollowIdChangesMigration } from '@core/database/migrations/085_site_references_follow_id_changes';
import { TenantHostPluginsMigration } from '@core/database/migrations/086_tenant_host_plugins';
import { SsrRendererNodeToNativeMigration } from '@core/database/migrations/087_ssr_renderer_node_to_native';
import { WorkspaceOwnerAccountsVisibleMigration } from '@core/database/migrations/088_workspace_owner_accounts_visible';
import { WorkspaceSaleOwnerIsRoleHolderMigration } from '@core/database/migrations/089_workspace_sale_owner_is_role_holder';
import { WorkspaceSaleBuyerMigration } from '@core/database/migrations/090_workspace_sale_buyer';
import { EmailRetryMigration } from '@core/database/migrations/091_email_retry';
import { WorkspaceWithoutOwnHostMigration } from '@core/database/migrations/092_workspace_without_own_host';
import { WorkspaceSaleOwnerRecordedMigration } from '@core/database/migrations/093_workspace_sale_owner_recorded';
import { SessionsOfErasedSitesMigration } from '@core/database/migrations/094_sessions_of_erased_sites';
import { PluginKeyCountersMigration } from '@core/database/migrations/095_plugin_key_counters';
import { SitePublicAddressMigration } from '@core/database/migrations/096_site_public_address';
import { SessionOpenedByMigration } from '@core/database/migrations/097_session_opened_by';
import { AddressesNoSiteServesMigration } from '@core/database/migrations/098_addresses_no_site_serves';
import { FeatureRulesMigration } from '@core/database/migrations/099_feature_rules';
import { FeatureComparisonsMigration } from '@core/database/migrations/100_feature_comparisons';

/** `MigrationLoader` requires compiled files at runtime; under vitest the set is handed over directly. */
const MIGRATIONS = [
  new InitialFrameworkMigration(), new PeopleIdentityMigration(), new SystemDeliveryRecordsMigration(),
  new FileSharesAndGrantsMigration(), new MultiSitePlatformMigration(), new SourcesMigration(),
  new SiteLifecycleMigration(), new CertificatesMigration(), new SiteOwnedDataMigration(),
  new SourcesTableOnSqliteMigration(),
  new TimestampsCarryTheirZoneMigration(),
  new ReadOnlyInspectorRoleMigration(),
  new SiteRolesMigration(),
  new SignedTenantBindingMigration(),
  new PushSubscriptionsMigration(),
  new ChannelConsentsMigration(),
  new SourcesNamespaceMigration(),
  new SourcesPublishToSiteMigration(),
  new RecordVersionsLookupMigration(),
  new SchedulerRunsMigration(),
  new PluginSlugFollowsRenamesMigration(),
  new PluginPlatformPartsMigration(),
  new PluginPlatformHandoffsMigration(),
  new SiteConsolePathMigration(),
  new PersonFieldsMigration(),
  new StoredApiAddressesWithoutVersionMigration(),
  new EventDeliveriesMigration(),
  new EventDedupeMigration(),
  new SourcesRequiredCoreMigration(),
  new EdgeStopsMigration(),
  new EdgeIdentityMigration(),
  new EmailLogMigration(),
  new EdgeStopAlertedMigration(),
  new AppliedErasuresMigration(),
  new AccountSecondFactorOnPlatformMigration(),
  new SiteCirclesMigration(),
  new AccountScopesMigration(),
  new MasterAdminsMigration(),
  new CircleAdminsMigration(),
  new CircleSignInMigration(),
  new MediaFoldersTenantColumnMigration(),
  new SiteReferencesFollowIdChangesMigration(),
  new TenantHostPluginsMigration(),
  new SsrRendererNodeToNativeMigration(), new WorkspaceOwnerAccountsVisibleMigration(), new WorkspaceSaleOwnerIsRoleHolderMigration(), new WorkspaceSaleBuyerMigration(), new EmailRetryMigration(),
  new WorkspaceWithoutOwnHostMigration(), new WorkspaceSaleOwnerRecordedMigration(), new SessionsOfErasedSitesMigration(), new PluginKeyCountersMigration(), new SitePublicAddressMigration(), new SessionOpenedByMigration(),
 new AddressesNoSiteServesMigration(),
 new FeatureRulesMigration(),
 new FeatureComparisonsMigration(),
];

/** The consolidated nine, then everything written after the consolidation. */
const VERSIONS = [1, 9, 11, 15, 19, 31, 39, 40, 45, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100];

/**
 * Framework migrations 1–52 were consolidated into nine. Each keeps the number of one version it
 * replaced, and these pin the three situations a database can be in when it meets them: fresh, fully
 * migrated, or stopped part-way — the one that must be refused rather than silently half-applied.
 *
 * That a fresh install comes out IDENTICAL to one built by the old 52 was proven separately, on
 * PostgreSQL, SQLite and MariaDB, by diffing the schema and seed data of both; this runs on SQLite so
 * the fresh path is exercised on every CI run.
 */
describe('consolidated framework migrations', () => {
  const files: string[] = [];

  beforeEach(() => {
    vi.spyOn(MigrationLoader, 'load').mockReturnValue(MIGRATIONS as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const file of files.splice(0)) fs.rmSync(file, { force: true });
  });

  const freshDatabase = async () => {
    const file = path.join(os.tmpdir(), `fromcode-consolidation-${Date.now()}-${Math.random()}.db`);
    files.push(file);
    const db: any = DatabaseFactory.create(`sqlite:${file}`);
    await db.connect();
    return db;
  };

  const recordVersions = async (db: any, versions: number[]) => {
    await db.ensureMigrationTable('_system_migrations');
    for (const version of versions) {
      await db.insert('_system_migrations', { name: `migration ${version}`, version, batch: 1 });
    }
  };

  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

  it('ships the nine consolidated migrations, each at a version the range already had, then 53 onwards', () => {
    const dir = path.join(__dirname, '..', 'migrations');
    const shipped = fs.readdirSync(dir).filter((file) => /^\d{3}_[a-z0-9_]+\.ts$/.test(file));
    expect(shipped.map((file) => Number(file.slice(0, 3)))).toEqual(VERSIONS);
    expect(MIGRATIONS.map((migration) => migration.version)).toEqual(VERSIONS);
  });

  it('builds a fresh install in one pass', async () => {
    const db = await freshDatabase();

    await new MigrationManager(db).migrate();

    const recorded = await db.find('_system_migrations', {});
    expect(recorded.map((row: any) => Number(row.version))).toEqual(VERSIONS);
    for (const table of ['_system_plugins', '_system_tenants', '_system_sources_builds', '_system_certificates', 'people']) {
      expect(await db.tableExists(table)).toBe(true);
    }
    expect(await db.findOne('_system_roles_permissions', { role_slug: 'admin', permission_name: 'system:deploy:restart' })).toBeTruthy();
    expect(await db.findOne('_system_roles', { slug: 'inspector' })).toBeTruthy();
    expect(await db.findOne('_system_roles_permissions', { role_slug: 'inspector', permission_name: 'database:read' })).toBeTruthy();
  });

  it('runs none of the consolidated migrations on a database that already ran 1–52', async () => {
    const db = await freshDatabase();
    await recordVersions(db, range(1, 52));

    await new MigrationManager(db).migrate();

    // Only what came after the consolidation runs; nothing consolidated re-creates a table.
    expect(await db.tableExists('_system_plugins')).toBe(false);
    const recorded = await db.find('_system_migrations', {});
    expect(recorded.map((row: any) => Number(row.version)).filter((version: number) => version > 52)).toEqual([53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100]);
  });

  it('refuses a database that stopped part-way, before running anything', async () => {
    const db = await freshDatabase();
    await recordVersions(db, range(1, 30));

    await expect(new MigrationManager(db).migrate()).rejects.toThrow(/stopped at framework migration 30/);
    expect(await db.tableExists('_system_plugins')).toBe(false);
  });

  it('judges only framework migrations — a plugin migration says nothing about the framework schema', () => {
    expect(() => MigrationConsolidationGuard.assertComplete([{ name: 'plugin:alpha:1', version: 3 }])).not.toThrow();
    expect(() => MigrationConsolidationGuard.assertComplete([])).not.toThrow();
    expect(() => MigrationConsolidationGuard.assertComplete([{ name: 'x', version: 52 }, { name: 'y', version: 53 }])).not.toThrow();
  });
});
