
// ── Barrel file (re-exports only) ──────────────────────────────────────────

// Schema tables
export * from '@database/schema';

// Dynamic schema builder
export * from '@database/dynamic-schema';
export * from '@database/contracts.generated';

// Core types and interfaces

// Utilities
export * from '@database/table-resolver';
export { PhysicalTableNameUtils } from '@database/physical-table-name-utils';
export { NamingStrategy } from '@database/naming-strategy';
export { TableArgMethods } from '@database/table-arg-methods';
export { TableResolver } from '@database/table-resolver';
export { BaseMigration } from '@database/base-migration';
export { SchemaKeyField } from '@database/schema-key-field';
export { TenantColumn } from '@database/tenant/tenant-column';
export { SchemaReconcileOutcome } from '@database/schema-reconcile-outcome';
export * from '@database/row-timestamp-column';
export { RowProtectionSql } from '@database/dialects/postgres/protection/row-protection-sql';
export { TenantPolicySpec } from '@database/tenant/policies/tenant-policy-spec';
export { SharedReadPolicySpec } from '@database/tenant/policies/shared-read-policy-spec';
export { PlatformKeysVisiblePolicySpec } from '@database/tenant/policies/platform-keys-visible-policy-spec';
export { JournalPolicySpec } from '@database/tenant/policies/journal-policy-spec';
export { TenantSettingsPolicySpec } from '@database/tenant/policies/tenant-settings-policy-spec';
export { UnownedReadPolicySpec } from '@database/tenant/policies/unowned-read-policy-spec';
export { TenantConnectionScope } from '@database/tenant/tenant-connection-scope';
export { TenantClientParking } from '@database/tenant/tenant-client-parking';
// The EXECUTING halves of Postgres tenancy. `TenantIsolationSql` — the statements themselves — is
// deliberately NOT exported: callers get behaviour, never SQL text. These two are here because
// constructing the real implementation against a raw client is what an isolation integration test
// must do; asserting against a copy of the statements would prove only that the copy matches itself.
export { PostgresTenantIsolation } from '@database/dialects/postgres/tenant/tenant-isolation';
export { PostgresTenantSession } from '@database/dialects/postgres/tenant/tenant-session';
export { DatabaseConnectionUrls } from '@database/tenant/database-connection-urls';
export { DatabaseRole } from '@database/roles/database-role';
export { DatabaseRolePlan } from '@database/roles/database-role-plan';
export { DatabaseBackupRole } from '@database/roles/database-backup-role';
export { DatabaseRoleOutcome } from '@database/roles/database-role-outcome';
export * from '@database/naming-strategy';
export { DatabaseFactory } from '@database/database-factory';

// Building SQL: the tag and operators, declared tables and their columns, and rendering.
export { Sql } from '@database/sql/sql';
export { SqlFragment } from '@database/sql/sql-fragment';
export { SqlTable } from '@database/sql/sql-table';
export { SqlColumn } from '@database/sql/sql-column';
export { SqlColumns } from '@database/sql/sql-columns';
export { SqlColumnBuilder } from '@database/sql/sql-column-builder';
export { SqlRenderer } from '@database/sql/sql-renderer';

export { DatabasePoolRegistry } from '@database/pool/database-pool-registry';
