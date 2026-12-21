import { AccountIsolationSql } from '@database/dialects/postgres/tenant/account-isolation-sql';
import { TenantIsolationSql } from '@database/dialects/postgres/tenant/tenant-isolation-sql';
import { TenantOwnershipSql } from '@database/dialects/postgres/tenant/tenant-ownership-sql';
import { PostgresTenantOwnerKey } from '@database/dialects/postgres/tenant/tenant-owner-key';
import { TenantColumn } from '@database/tenant/tenant-column';
import { IScopedUniqueRules } from '@database/interfaces/scoped-unique-rules.interface';
import { ITenantBlindUniqueRule } from '@database/interfaces/tenant-blind-unique-rule.interface';
import { ITenantIsolation } from '@database/interfaces/tenant-isolation.interface';
import { ITenantUniqueCollision } from '@database/interfaces/tenant-unique-collision.interface';
import { TenantPolicySpec } from '@database/tenant/policies/tenant-policy-spec';
import { ISqlRunner } from '@database/interfaces/sql-runner.interface';
import { PostgresTenantPolicyRenderer } from '@database/dialects/postgres/tenant/postgres-tenant-policy-renderer';
import { TenantBindingSql } from '@database/dialects/postgres/tenant/tenant-binding-sql';
import { TenantBindingKey } from '@database/dialects/postgres/tenant/tenant-binding-key';


/**
 * Tenant isolation as Postgres implements it: row-level security.
 *
 * Takes a RUNNER rather than the pool, for the same reason `PostgresRoleProvisioner` does — the
 * manager's `queryRaw` picks the right connection (the request's held client inside a tenant scope,
 * the pool otherwise), and this class must not make that choice for itself. Every statement it
 * issues therefore lands exactly where the same statement landed before this class existed.
 */
export class PostgresTenantIsolation implements ITenantIsolation {
  /** Installed once per process, before the first policy that calls it (see ensureVerifier). */
  private verifier: Promise<void> | null = null;

  constructor(private readonly run: ISqlRunner) {}

  async isolateAccounts(): Promise<void> {
    await this.ensureVerifier();
    await this.runAll(AccountIsolationSql.statements());
  }

  async addTenantColumn(table: string): Promise<void> {
    await this.runAll(TenantIsolationSql.columnStatementsFor(table));
  }

  async enforceIsolation(table: string): Promise<void> {
    await this.ensureVerifier();
    await this.runAll(TenantIsolationSql.enforcementStatementsFor(table));
  }

  async isolateTable(table: string): Promise<void> {
    await this.ensureVerifier();
    await this.runAll(TenantIsolationSql.statementsFor(table));
  }

  async releaseTable(table: string, policies: string[]): Promise<void> {
    await this.runAll(TenantIsolationSql.removalStatementsFor(table, policies));
  }

  async listPolicies(): Promise<Array<{ table: string; policy: string }>> {
    const rows = await this.run(TenantIsolationSql.isolatedPoliciesStatement());
    return (rows ?? [])
      .map((row) => ({
        table: String(row?.tablename ?? '').trim(),
        policy: String(row?.policyname ?? '').trim(),
      }))
      .filter((entry) => entry.table !== '' && entry.policy !== '');
  }

  async applyPolicy(spec: TenantPolicySpec): Promise<void> {
    await this.ensureVerifier();
    await this.runAll(spec.render(new PostgresTenantPolicyRenderer()));
  }

  async scopeUniqueRules(table: string): Promise<IScopedUniqueRules> {
    const scoped: IScopedUniqueRules = { constraints: [], indexes: [] };

    const constraints = await this.run(
      TenantIsolationSql.tenantBlindUniqueConstraintsStatement(),
      [table, TenantColumn.NAME],
    );
    for (const rule of PostgresTenantIsolation.rulesOf(constraints)) {
      await this.run(TenantIsolationSql.scopeUniqueConstraintStatement(table, rule.name, rule.columns));
      scoped.constraints.push(rule);
    }

    const indexes = await this.run(
      TenantIsolationSql.tenantBlindUniqueIndexesStatement(),
      [table, TenantColumn.NAME],
    );
    for (const rule of PostgresTenantIsolation.rulesOf(indexes)) {
      await this.runAll(TenantIsolationSql.scopeUniqueIndexStatements(table, rule.name, rule.columns, rule.predicate));
      scoped.indexes.push(rule);
    }

    return scoped;
  }

  async scopeUniqueConstraint(table: string, constraint: string, columns: string[]): Promise<void> {
    await this.run(TenantIsolationSql.scopeUniqueConstraintStatement(table, constraint, columns));
  }

  async keysPerTenant(table: string): Promise<boolean> {
    const rows = await this.run(TenantIsolationSql.perTenantKeyStatement(), [table]);
    const keyed = rows?.[0]?.keyed;
    return keyed === true || keyed === 't';
  }

  /**
   * Attempted, not predicted. A `SELECT ... WHERE tenant_id IS NULL` cannot answer this: the caller is
   * NOSUPERUSER and NOBYPASSRLS and the table FORCEs row-level security, so unowned rows are hidden
   * from it while `ALTER TABLE` sees them perfectly well. The ALTER is the only honest question.
   *
   * Skipped when the column is already required, so this is a catalog read on every boot but an ALTER
   * only once.
   */
  async requireOwner(table: string): Promise<boolean> {
    const current = await this.run(TenantOwnershipSql.ownerRequiredStatement(table));
    const required = current?.[0]?.required;
    if (required === true || required === 't') return true;

    try {
      await this.run(TenantOwnershipSql.requireOwnerStatement(table));
      return true;
    } catch {
      // Unowned rows are present. The caller reports it; failing a boot over it would take the
      // platform down for data that is merely unreachable.
      return false;
    }
  }

  async releaseOwnerKey(table: string): Promise<boolean> {
    return new PostgresTenantOwnerKey(this.run).release(table);
  }

  async distinctOwners(table: string): Promise<string[]> {
    const { relax, owners, restore } = TenantOwnershipSql.distinctOwnerStatements(table);
    await this.run(relax);
    try {
      const rows = await this.run(owners);
      return (rows ?? []).map((row: any) => String(row.owner));
    } finally {
      // Restored whatever happened. Leaving FORCE off would let the OWNER read across sites from then
      // on, which is a different and worse fault than the one being checked for.
      await this.run(restore);
    }
  }

  async readAsOwner<T>(table: string, read: () => Promise<T>): Promise<T> {
    const { relax, restore } = TenantOwnershipSql.distinctOwnerStatements(table);
    await this.run(relax);
    try {
      return await read();
    } finally {
      await this.run(restore);
    }
  }

  async writeAcrossSites<T>(table: string, write: () => Promise<T>): Promise<T> {
    const forced = await this.run(TenantOwnershipSql.forcedForCurrentRoleStatement(table));
    const lift = forced?.[0]?.forced === true || forced?.[0]?.forced === 't';
    const { relax, restore } = TenantOwnershipSql.distinctOwnerStatements(table);
    if (lift) await this.run(relax);
    const result = await write();
    // Not in a `finally`: after a failed write the transaction is aborted and refuses the restore,
    // and its rollback undoes the lift anyway.
    if (lift) await this.run(restore);
    return result;
  }

  async columnsNamed(names: string[]): Promise<Array<{ table: string; column: string }>> {
    const rows = await this.run(TenantOwnershipSql.columnsNamedStatement(), [names]);
    return (rows ?? []).map((row: any) => ({ table: String(row.table), column: String(row.column) }));
  }

  async countUnassigned(table: string): Promise<number> {
    const rows = await this.run(TenantIsolationSql.unassignedCountStatement(table));
    return Number(rows?.[0]?.unassigned ?? 0);
  }

  /**
   * Counted first, then assigned. `queryRaw` hands back ROWS, not pg's `rowCount`, so an UPDATE
   * reports nothing about how much it touched — and the count is what the caller reports to the
   * operator. Both statements run on the same connection, and nothing else writes a NULL owner into
   * a table being adopted, so the count is the number assigned.
   */
  async assignUnassigned(table: string, tenantId: string): Promise<number> {
    const unassigned = await this.countUnassigned(table);
    await this.run(TenantIsolationSql.backfillStatement(table), [tenantId]);
    return unassigned;
  }

  async unassignedCollisions(table: string, limit = 5): Promise<ITenantUniqueCollision[]> {
    const keys = PostgresTenantIsolation.rulesOf(await this.run(TenantIsolationSql.tenantScopedUniqueKeysStatement(), [table, TenantColumn.NAME]));
    const found: ITenantUniqueCollision[] = [];
    for (const key of keys) {
      const groups = await this.run(TenantIsolationSql.unassignedCollisionsStatement(table, key.columns, key.predicate, limit));
      for (const group of groups ?? []) {
        found.push({
          key: key.name,
          columns: key.columns,
          values: PostgresTenantIsolation.columnList(group?.values),
          ids: PostgresTenantIsolation.columnList(group?.ids).filter((id) => id && id !== 'NULL'),
        });
      }
    }
    return found;
  }

  /**
   * The signed-binding verifier every policy calls (TenantBindingSql), and this process's copy of the
   * key. Written before the first policy, because CREATE POLICY refuses a function that does not exist
   * yet — and re-run on every boot, so a change to the functions ships with the release. Needs no
   * secret from the environment: the key is generated in the database and read back here, over the
   * owner connection this always runs on.
   */
  private ensureVerifier(): Promise<void> {
    if (!this.verifier) {
      this.verifier = this.installVerifier().catch((error) => {
        this.verifier = null;
        throw error;
      });
    }
    return this.verifier;
  }

  /** Installs the verifier now, with this runner — see PostgresDatabaseManager.prepareTenantBinding. */
  async prepareBinding(): Promise<void> {
    await this.installVerifier();
  }

  private async installVerifier(): Promise<void> {
    const schema = String((await this.run(TenantBindingSql.currentSchemaStatement()))?.[0]?.schema ?? '');
    const install = TenantBindingSql.installStatements(schema);
    await this.runAll(install.before);
    await this.run(install.key);
    await this.runAll(install.after);
    TenantBindingKey.use(String((await this.run(install.readKey))?.[0]?.key ?? ''));
  }

  private async runAll(statements: string[]): Promise<void> {
    for (const statement of statements) {
      await this.run(statement);
    }
  }

  /** Rows from the catalog, minus the ones whose column list came back empty. */
  private static rulesOf(rows: Array<Record<string, unknown>>): ITenantBlindUniqueRule[] {
    return (rows ?? [])
      .map((row) => ({
        name: String(row?.name ?? ''),
        columns: PostgresTenantIsolation.columnList(row?.columns),
        ...(row?.predicate ? { predicate: String(row.predicate) } : {}),
      }))
      .filter((rule) => rule.name !== '' && rule.columns.length > 0);
  }

  /** `array_agg` arrives as a JS array from pg, or as `{a,b}` text through some paths. */
  private static columnList(value: unknown): string[] {
    if (Array.isArray(value)) return value.map((entry) => String(entry));
    const text = String(value ?? '').trim();
    if (!text.startsWith('{')) return text ? [text] : [];
    return text.slice(1, -1).split(',').map((entry) => entry.replace(/^"|"$/g, '').trim()).filter(Boolean);
  }
}
