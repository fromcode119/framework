import { AsyncLocalStorage } from 'async_hooks';
import { Pool, PoolClient } from 'pg';
import { PostgresTenantSession } from '@database/dialects/postgres/tenant/tenant-session';
import { PlatformPool } from '@database/tenant/platform-pool';
import { TenantScopeStore } from '@database/tenant/tenant-scope-store';
import { LazyTenantClient } from '@database/tenant/lazy-tenant-client';
import { OneShotTenantClient } from '@database/tenant/one-shot-tenant-client';
import { TenantClientParking } from '@database/tenant/tenant-client-parking';
import { IdleTenantClient } from '@database/tenant/idle-tenant-client';

/**
 * Holds ONE pooled client for the duration of a request, with `app.tenant_id` set on it.
 *
 * Why a held client and not `SET LOCAL`: the Postgres manager issues each statement through
 * `pool.query`, which takes an arbitrary client per statement. A session-level `SET` on the pool
 * would leak the tenant to whichever request next received that client, and `SET LOCAL` only lasts
 * for a transaction. Holding one client for the request gives every statement the same session,
 * with no long-running transaction and no lock retention.
 *
 * Why the client is acquired LAZILY (on the first statement) and can be RELEASED mid-scope: with
 * isolated plugins (T5) a scope often spans a wait on another process — the api proxies a request to
 * a plugin, a plugin's call reaches into a peer plugin — and a scope that grabbed a client up front
 * held it through that wait. Ten such waits and the pool was empty; the peer then needed a client to
 * answer, and both sides waited on each other until the deadline. A scope that touches no table
 * holds nothing; a host about to wait on a guest gives its client back (`releaseCurrent`) and takes a
 * fresh one, with the tenant set again, on its next statement.
 *
 * Once the scope has CLOSED (its `run` returned, its client was given back), a statement that still
 * arrives — an audit write after the response, a handler the client aborted — runs on a
 * OneShotTenantClient: taken, tenanted, used and released within that one statement. Re-acquiring
 * into the closed store was a leak nothing could ever release (see that class).
 *
 * A scope opened INSIDE another on the same pool is lent the outer one's client and gives it back when it
 * ends (IdleTenantClient). Going through the pool instead cost four bindings, each a round trip: clear, bind
 * for the inner scope, clear, bind again. Lent, it is bound once each way, and only if a statement needs it.
 * The client never leaves the request that way; whatever goes back to the pool is still cleared first.
 *
 * The client is cleared with `set_config(..., '', false)` before release. That is safe ONLY because
 * every policy compares through `nullif(..., '')`, so an empty setting matches nothing. With a bare
 * equality policy this same reset would put the connection into a phantom shared "empty tenant".
 */
export class TenantConnectionScope {
  private static readonly storage = new AsyncLocalStorage<TenantScopeStore>();

  /**
   * The connection this scope's statements must use, or undefined when not inside a scope. A lazy
   * stand-in: the pooled client behind it is taken on the first `query` and carries the scope's
   * tenant (or platform-admin marker) from then on.
   */
  /** Whether this scope's client on `pool` is between a `BEGIN` and its end. */
  static inTransaction(pool?: Pool): boolean {
    const store = TenantConnectionScope.storage.getStore();
    return !!store && (!pool || store.pool === pool) && store.inTransaction;
  }

  static currentClient(pool?: Pool): LazyTenantClient | undefined {
    const store = TenantConnectionScope.storage.getStore();
    if (!store) return undefined;
    // A scope belongs to ONE pool. A manager on another pool — the DDL/owner connection the schema
    // manager runs on — must not borrow the request's app-role client: an ALTER TABLE issued through
    // it fails as "must be owner", which is how new plugin tables silently stayed un-isolated on every
    // discovery refresh made from an admin request. That manager takes its own pool instead.
    if (pool && store.pool !== pool) return undefined;
    return new LazyTenantClient(
      () => (store.closed ? Promise.resolve(new OneShotTenantClient(store)) : TenantConnectionScope.acquire(store)),
      (open) => { store.inTransaction = open; },
      (client) => client instanceof OneShotTenantClient || store.client === client,
    );
  }

  static async run<T>(pool: Pool, tenantId: string, fn: () => Promise<T>): Promise<T> {
    const tenant = String(tenantId ?? '').trim();
    if (!tenant) {
      throw new Error('TenantConnectionScope.run: empty tenant id; refusing to open an untenanted scope.');
    }
    return TenantConnectionScope.open(TenantConnectionScope.store(pool, tenant, false), fn);
  }

  /**
   * A scope acting for a PLATFORM ADMIN: no tenant, and the marker the `_system_meta` policy's
   * WITH CHECK looks for on a tenant-less row. This is how a platform setting is written as the
   * platform's row from a request that is otherwise bound to a site. Cleared on release like the tenant.
   */
  static async runAsPlatformAdmin<T>(pool: Pool, fn: () => Promise<T>): Promise<T> {
    return TenantConnectionScope.open(TenantConnectionScope.store(pool, null, true), fn);
  }

  /**
   * Give the current scope's client back to the pool NOW — for a host about to wait on another
   * process. The scope stays open: its next statement takes a fresh client and sets the tenant again.
   */
  static async releaseCurrent(): Promise<void> {
    const store = TenantConnectionScope.storage.getStore();
    if (!store) return;
    store.releases += 1;
    if (store.pending) await store.pending.catch(() => undefined);
    // Mid-transaction the client IS the transaction: giving it back would commit nothing and run the
    // rest of the work on another connection that cannot see what was written (a tenant import inserts
    // parents, then children, inside one BEGIN). The host's wait on a guest then simply keeps the client.
    if (store.inTransaction) return;
    await TenantConnectionScope.release(store);
  }

  /**
   * A scope like `run`'s, that starts from the client `parking` kept from the invocation's previous
   * run (already bound to the same site) and, when it ends cleanly, parks its client there again
   * instead of clearing it. See TenantClientParking for when a client is parked and when it is not.
   *
   * The store is still this run's own and still closes when the run returns, so a statement that
   * trails the run takes a one-shot client — it can never land on a client the next run is using.
   */
  static async runParked<T>(parking: TenantClientParking, fn: () => Promise<T>): Promise<T> {
    const store = TenantConnectionScope.store(parking.pool, parking.tenantId, false);
    store.client = parking.take();
    try {
      return await TenantConnectionScope.storage.run(store, fn);
    } finally {
      if (store.pending) await store.pending.catch(() => undefined);
      store.closed = true;
      const client = store.client;
      if (client && !store.inTransaction && parking.park(client)) store.client = null;
      await TenantConnectionScope.release(store);
    }
  }

  /** Clears a client's binding and gives it back to `pool` — or destroys it when it cannot be cleared. */
  static async handBack(pool: Pool, client: PoolClient): Promise<void> {
    try {
      await PostgresTenantSession.clear(client, PlatformPool.marks(pool));
    } catch (error) {
      // A client that cannot be cleared must never be reused carrying a stale tenant. `release()`
      // with no argument hands it straight back to the pool, markers and all — pg only DESTROYS a
      // client released with an error. A clear fails on a client left mid-transaction or with a
      // broken session; either way it is thrown away, never lent to the next request.
      client.release(error as Error);
      return;
    }
    client.release();
  }

  private static async open<T>(store: TenantScopeStore, fn: () => Promise<T>): Promise<T> {
    // A scope opened INSIDE another on the same pool would hold the outer scope's client while it
    // waits for one of its own. Under concurrency that is the whole pool held and every request
    // queued for a second client — a deadlock until something times out (a site's page data read the
    // platform's sign-in switches this way, and every storefront stalled in 12 s steps). The outer
    // scope lends its client instead, and is given it back when this one ends.
    await TenantConnectionScope.borrow(store);
    const releases = store.outer?.releases;
    try {
      return await TenantConnectionScope.storage.run(store, fn);
    } finally {
      if (store.pending) await store.pending.catch(() => undefined);
      store.closed = true;
      if (store.outer?.releases === releases) TenantConnectionScope.giveToOuter(store);
      await TenantConnectionScope.release(store);
    }
  }

  /** A store opened from here: inside the current scope when that one is on the same pool and still open. */
  private static store(pool: Pool, tenantId: string | null, platformAdmin: boolean): TenantScopeStore {
    const current = TenantConnectionScope.storage.getStore();
    const outer = current && current.pool === pool && !current.closed ? current : null;
    return new TenantScopeStore(pool, tenantId, platformAdmin, new IdleTenantClient((client) => TenantConnectionScope.handBack(pool, client)), outer);
  }

  /** Takes the enclosing scope's client for `store` — never mid-transaction (see releaseCurrent). */
  private static async borrow(store: TenantScopeStore): Promise<void> {
    const outer = store.outer;
    if (!outer) return;
    if (outer.pending) await outer.pending.catch(() => undefined);
    if (outer.inTransaction) return;
    const client = outer.client;
    const lent = client ? { client, binding: outer.binding } : outer.idle.take();
    outer.client = null;
    if (lent) store.idle.keep(lent.client, lent.binding);
  }

  /** Hands an ending scope's client to the one around it, unless it is mid-transaction or somebody waits for the pool. */
  private static giveToOuter(store: TenantScopeStore): void {
    const outer = store.outer;
    if (!outer || outer.closed || outer.client || outer.pending || store.inTransaction) return;
    if ((store.pool as { waitingCount?: number }).waitingCount) return;
    const held = store.client ? { client: store.client, binding: store.binding } : store.idle.take();
    if (!held) return;
    if (outer.idle.keep(held.client, held.binding)) store.client = null;
    else if (!store.client) store.idle.keep(held.client, held.binding);
  }

  private static acquire(store: TenantScopeStore): Promise<PoolClient> {
    if (store.client) return Promise.resolve(store.client);
    if (store.pending) return store.pending;
    store.pending = (async () => {
      // One this scope was lent, or one the scope around it is not using, before asking the pool for another.
      const idle = store.idle.take() ?? store.outer?.idle.take() ?? null;
      const client = idle?.client ?? await store.pool.connect();
      try {
        if (idle?.binding !== store.binding) await PostgresTenantSession.bind(client, { tenantId: store.tenantId, platformAdmin: store.platformAdmin });
      } catch (error) {
        client.release(error as Error);
        throw error;
      }
      store.client = client;
      return client;
    })();
    store.pending.finally(() => { store.pending = null; }).catch(() => undefined);
    return store.pending;
  }

  private static async release(store: TenantScopeStore): Promise<void> {
    const client = store.client;
    store.client = null;
    store.inTransaction = false;
    await store.idle.giveBack();
    if (!client) return;
    await TenantConnectionScope.handBack(store.pool, client);
  }
}
