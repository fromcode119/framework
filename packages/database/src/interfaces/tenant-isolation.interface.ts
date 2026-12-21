import { TenantPolicySpec } from '@database/tenant/policies/tenant-policy-spec';
import { IScopedUniqueRules } from '@database/interfaces/scoped-unique-rules.interface';
import { ITenantUniqueCollision } from '@database/interfaces/tenant-unique-collision.interface';

/**
 * Tenant isolation, as a capability of the driver that implements it.
 *
 * This exists so that NO code outside the owning dialect writes, reads, or executes a tenancy SQL
 * string. Row-level security is Postgres-only — `CREATE POLICY`, `FORCE ROW LEVEL SECURITY`,
 * `set_config` and the `pg_*` catalog have no portable form — and for a long time that SQL sat in a
 * dialect-neutral folder, which had two visible costs: every caller guarded with its own
 * `dialect !== 'postgres'` string compare, and the statements travelled far enough from the driver
 * that a browser build needed an empty stub of them to resolve.
 *
 * Callers that legitimately skip ask `db.supportsTenantIsolation()` ONCE. They never type-check this
 * object: it is always present, and on a driver with no isolation strategy every method REFUSES
 * rather than doing nothing — a no-op would let a caller believe a table is isolated when it is not,
 * which is the failure this whole layer exists to prevent.
 */
export interface ITenantIsolation {
  /**
   * Keeps accounts apart by scope: an email and a username become unique within the account's scope
   * instead of across the platform, and a site's connection sees only the accounts that belong on that
   * site. Idempotent.
   */
  isolateAccounts(): Promise<void>;

  /**
   * The ownership column and its index — the half that is safe on a deployment with no tenants.
   *
   * Adoption needs this separately: it stamps every table that HAS the column, but on a deployment
   * whose tables predate tenancy the column does not exist yet, so adoption stamped nothing and
   * those rows were left with no owner (measured on a real adoption: 20 rows across 8 tables).
   */
  addTenantColumn(table: string): Promise<void>;

  /** ENABLE + FORCE row-level security and the generic isolation policy. Idempotent. */
  enforceIsolation(table: string): Promise<void>;

  /**
   * Column, index, RLS and policy in one call, for a caller with nothing to do in between.
   * `SchemaManager` deliberately does NOT use this: it counts orphaned rows and scopes unique rules
   * between the two halves, which it can only do before FORCE RLS hides those rows from itself.
   */
  isolateTable(table: string): Promise<void>;

  /**
   * Drops the named policies, NO FORCE, DISABLE — for a deployment that has no tenants, where a
   * policy matches no row and empties the site.
   *
   * The ownership COLUMN is deliberately kept: dropping it would destroy the ownership of rows
   * written while the deployment did have tenants, and this path exists to repair an installation,
   * never to lose anything.
   */
  releaseTable(table: string, policies: string[]): Promise<void>;

  /** Every tenant policy currently in place, by table — the bespoke ones included. */
  listPolicies(): Promise<Array<{ table: string; policy: string }>>;

  /** Applies one policy the generic rule cannot express. Idempotent. */
  applyPolicy(spec: TenantPolicySpec): Promise<void>;

  /**
   * Rewrites every tenant-blind UNIQUE constraint and stand-alone unique index on `table` to
   * `(cols…, tenant_id)`, and reports what it rewrote.
   *
   * A rule written for one site — "one page per slug" — silently becomes "one page per slug across
   * every customer" once the table is shared. Uniques a FOREIGN KEY depends on are left alone.
   */
  scopeUniqueRules(table: string): Promise<IScopedUniqueRules>;

  /** The named primitive, for a migration that already knows the constraint it wrote. */
  scopeUniqueConstraint(table: string, constraint: string, columns: string[]): Promise<void>;

  /**
   * Whether this table's PRIMARY KEY names the ownership column, so each site has its own id space.
   *
   * An import asks before deciding whether it may keep the ids its archive arrives with. Keeping them
   * on a table whose key is still `id` alone would collide with another site's rows; renumbering
   * instead means rewriting every reference, which is only correct while the catalog of references is
   * complete — and twice it was not. So the answer has to come from the schema, not from an
   * assumption about which migrations have run.
   */
  keysPerTenant(table: string): Promise<boolean>;

  /**
   * Make the ownership column REQUIRED, so a row belonging to nobody cannot be written.
   *
   * Returns whether the table now refuses one. `false` means it still holds unowned rows — the
   * constraint is what reports that, and the answer is to give them an owner or remove them.
   *
   * Isolation stops a site reading another site's rows. This is the other half: without it, anything
   * inserting outside a tenant scope silently writes a row no site can ever read, because the column
   * defaults to the current tenant and that is NULL outside a scope.
   */
  requireOwner(table: string): Promise<boolean>;

  /**
   * Take the site out of a table's key and stop requiring it — for a deployment with NO tenants, where
   * there is no site for a row to name and a key that includes one refuses every insert.
   *
   * Returns whether the table changed. Never called while tenants exist.
   */
  releaseOwnerKey(table: string): Promise<boolean>;

  /**
   * Which sites this table's rows belong to (at most a handful — the question is only ever whether
   * it is more than one).
   *
   * Asked before isolation is removed. A deployment can reach zero tenants while its tables still
   * hold several customers' records — deleting a site removes its row, not its rows — and dropping
   * row-level security then makes every one of them readable by whoever is at the admin.
   */
  distinctOwners(table: string): Promise<string[]>;

  /**
   * Runs `read` while the owner can see EVERY site's rows of `table`, then puts isolation back.
   *
   * For the one question that is about the table rather than any site — which rows would break a
   * unique index being built over it. FORCE is lifted for the duration and restored whatever happens;
   * the runtime role stays bound by its policy throughout.
   */
  readAsOwner<T>(table: string, read: () => Promise<T>): Promise<T>;

  /** Rows with no owner — invisible to every tenant, so they must be said out loud. */
  countUnassigned(table: string): Promise<number>;

  /** Assigns those rows to `tenantId`. Never invents one — the caller names the tenant. */
  assignUnassigned(table: string, tenantId: string): Promise<number>;

  /**
   * Unowned rows that {@link assignUnassigned} could not give one owner, because a per-site UNIQUE rule
   * would then refuse them. Asked before assigning, so the operator is told which rows, not a raw
   * constraint error half a minute in. At most `limit` groups per rule.
   */
  unassignedCollisions(table: string, limit?: number): Promise<ITenantUniqueCollision[]>;

  /**
   * Runs `write` while the owner may move rows of `table` from one site to another, for giving a site a
   * new id. FORCE is lifted only when it is in place and the role does not bypass row security anyway,
   * and put back afterwards. Meant to run inside the caller's transaction, so no other connection ever
   * sees it lifted and a failure rolls the lift back with everything else.
   */
  writeAcrossSites<T>(table: string, write: () => Promise<T>): Promise<T>;

  /** Every table of the current schema with a column of one of these names — where a site id may be kept. */
  columnsNamed(names: string[]): Promise<Array<{ table: string; column: string }>>;
}
