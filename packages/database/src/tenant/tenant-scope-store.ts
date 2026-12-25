import { Pool, PoolClient } from 'pg';
import { IdleTenantClient } from '@database/tenant/idle-tenant-client';
import { TenantBindingSql } from '@database/dialects/postgres/tenant/tenant-binding-sql';

/** One open tenant scope: which pool, which tenant (or the platform-admin marker), and the client it holds right now, if any. */
export class TenantScopeStore {
  client: PoolClient | null = null;
  pending: Promise<PoolClient> | null = null;
  /** True between a `BEGIN` and its `COMMIT`/`ROLLBACK` on the held client: the client must not be given back mid-transaction. */
  inTransaction = false;
  /**
   * Set once the scope's `run` has returned and its client was given back. A statement that arrives
   * after this point belongs to work the response did not wait for; it must not re-acquire into this
   * store (see OneShotTenantClient).
   */
  closed = false;
  /** How often this scope was asked to give its client up (`releaseCurrent`): a client lent before that never comes back to it. */
  releases = 0;
  /** What a client must be bound to before a statement of this scope runs on it. */
  readonly binding: string;

  constructor(
    readonly pool: Pool,
    /** Null for a platform-admin scope, which runs untenanted. */
    readonly tenantId: string | null,
    readonly platformAdmin: boolean,
    /** A client held but not in use (see IdleTenantClient). */
    readonly idle: IdleTenantClient,
    /** The scope this one was opened inside, on the same pool. */
    readonly outer: TenantScopeStore | null = null,
  ) {
    this.binding = TenantBindingSql.stateOf({ tenantId, platformAdmin });
  }
}
