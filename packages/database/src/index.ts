
// ── Barrel file (re-exports only) ──────────────────────────────────────────

// Schema tables
export * from '@database/schema';

// Dynamic schema builder
export * from '@database/dynamic-schema';
export * from '@database/interfaces/dynamic-field.interface';
export * from '@database/interfaces/dynamic-table-options.interface';

// Core types and interfaces
export * from '@database/interfaces/schema-field.interface';
export * from '@database/interfaces/index-column.interface';
export * from '@database/interfaces/index-condition.interface';
export * from '@database/interfaces/schema-collection.interface';
export * from '@database/interfaces/json-rows.interface';
export * from '@database/interfaces/join-clause.interface';
export { AggregateBucketUnit } from '@database/enums/aggregate-bucket-unit.enum';
export { AggregateFunction } from '@database/enums/aggregate-function.enum';
export * from '@database/interfaces/aggregate-bucket.interface';
export * from '@database/interfaces/aggregate-measure.interface';
export * from '@database/interfaces/aggregate-order.interface';
export * from '@database/interfaces/aggregate-options.interface';
export * from '@database/interfaces/database-manager.interface';
export * from '@database/interfaces/migration-tenant-scope.interface';
export * from '@database/interfaces/database-driver-creator.interface';
export * from '@database/interfaces/table-name-resolver.interface';

// Utilities
export * from '@database/table-resolver';
export { PhysicalTableNameUtils } from '@database/physical-table-name-utils';
export { NamingStrategy } from '@database/naming-strategy';
export { TableArgMethods } from '@database/table-arg-methods';
export { TableResolver } from '@database/table-resolver';
export * from '@database/interfaces/physical-table-reference.interface';
export { BaseMigration } from '@database/base-migration';
export { SchemaKeyField } from '@database/schema-key-field';
export { TenantColumn } from '@database/tenant/tenant-column';
export { SchemaReconcileOutcome } from '@database/schema-reconcile-outcome';
export * from '@database/row-timestamp-column';
export * from '@database/interfaces/column-stats.interface';
export * from '@database/interfaces/scoped-unique-rules.interface';
export * from '@database/interfaces/tenant-blind-unique-rule.interface';
export * from '@database/interfaces/tenant-isolation.interface';
export * from '@database/interfaces/row-protection.interface';
export { RowProtectionSql } from '@database/dialects/postgres/protection/row-protection-sql';
export * from '@database/interfaces/schema-introspection.interface';
export * from '@database/interfaces/foreign-key-reference.interface';
export { TenantPolicySpec } from '@database/tenant/policies/tenant-policy-spec';
export { SharedReadPolicySpec } from '@database/tenant/policies/shared-read-policy-spec';
export { PlatformKeysVisiblePolicySpec } from '@database/tenant/policies/platform-keys-visible-policy-spec';
export { JournalPolicySpec } from '@database/tenant/policies/journal-policy-spec';
export { TenantSettingsPolicySpec } from '@database/tenant/policies/tenant-settings-policy-spec';
export { UnownedReadPolicySpec } from '@database/tenant/policies/unowned-read-policy-spec';
export { TenantConnectionScope } from '@database/tenant/tenant-connection-scope';
export { TenantClientParking } from '@database/tenant/tenant-client-parking';
export * from '@database/interfaces/tenant-scope-lease.interface';
// The EXECUTING halves of Postgres tenancy. `TenantIsolationSql` — the statements themselves — is
// deliberately NOT exported: callers get behaviour, never SQL text. These two are here because
// constructing the real implementation against a raw client is what an isolation integration test
// must do; asserting against a copy of the statements would prove only that the copy matches itself.
export { PostgresTenantIsolation } from '@database/dialects/postgres/tenant/tenant-isolation';
export { PostgresTenantSession } from '@database/dialects/postgres/tenant/tenant-session';
export { DatabaseConnectionUrls } from '@database/tenant/database-connection-urls';
export { DatabaseRole } from '@database/roles/database-role';
export { DatabaseRolePlan } from '@database/roles/database-role-plan';
export { DatabaseRoleOutcome } from '@database/roles/database-role-outcome';
export * from '@database/naming-strategy';
export { DatabaseFactory } from '@database/database-factory';
export * from '@database/dialects/interfaces/database-backup-context.interface';
export * from '@database/dialects/interfaces/database-backup-handler.interface';
export * from '@database/dialects/interfaces/database-dialect-definition.interface';
export * from '@database/dialects/interfaces/database-dialect-resolver.interface';

// Building SQL: the tag and operators, declared tables and their columns, and rendering.
export { Sql } from '@database/sql/sql';
export { SqlFragment } from '@database/sql/sql-fragment';
export { SqlTable } from '@database/sql/sql-table';
export { SqlColumn } from '@database/sql/sql-column';
export { SqlColumns } from '@database/sql/sql-columns';
export { SqlColumnBuilder } from '@database/sql/sql-column-builder';
export { SqlRenderer } from '@database/sql/sql-renderer';
export * from '@database/interfaces/sql-tag.interface';

export { SchemaReconcileState } from '@database/enums/schema-reconcile-state.enum';
export { SortDirection } from '@database/enums/sort-direction.enum';
export { DatabasePoolRegistry } from '@database/pool/database-pool-registry';
export * from '@database/interfaces/database-pool-snapshot.interface';
