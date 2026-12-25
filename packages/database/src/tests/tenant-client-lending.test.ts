import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantConnectionScope } from '@database/tenant/tenant-connection-scope';
import { IdleTenantClient } from '@database/tenant/idle-tenant-client';
import { TenantBindingSql } from '@database/dialects/postgres/tenant/tenant-binding-sql';
import { TenantBindingKey } from '@database/dialects/postgres/tenant/tenant-binding-key';

TenantBindingKey.use('test-key');

/** A connection that knows what it is bound to and writes down what every statement ran under. */
class BoundClient {
  readonly processID: number;
  binding = 'unbound';
  released = false;
  bindings = 0;
  constructor(id: number, private readonly log: string[]) { this.processID = id; }
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }> {
    const binds = text === TenantBindingSql.bindStatement() || text === TenantBindingSql.openStatement();
    if (binds) { this.binding = String(values?.[0]); this.bindings += 1; }
    else this.log.push(`${text}@${this.binding}`);
    return Promise.resolve({ rows: [{ nonce: 'n' }] });
  }
  release(): void { this.released = true; }
}

class Pool {
  readonly clients: BoundClient[] = [];
  readonly log: string[] = [];
  waitingCount = 0;
  async connect() { const client = new BoundClient(100 + this.clients.length, this.log); this.clients.push(client); return client as any; }
}

const run = (text: string) => TenantConnectionScope.currentClient()!.query(text);

describe('a scope inside a scope', () => {
  let pool: Pool;
  beforeEach(() => { pool = new Pool(); });
  afterEach(() => { vi.useRealTimers(); });

  it('uses the outer connection, each statement under its own binding, and clears it once at the end', async () => {
    await TenantConnectionScope.run(pool as any, 't1', async () => {
      await run('a');
      await TenantConnectionScope.runAsPlatformAdmin(pool as any, () => run('b'));
      await run('c');
    });
    expect(pool.log).toEqual(['a@tenant:t1', 'b@platform', 'c@tenant:t1']);
    expect(pool.clients).toHaveLength(1);
    expect(pool.clients[0]).toMatchObject({ binding: 'none', released: true, bindings: 4 });
  });

  it('binds nothing for an inner scope that asks nothing', async () => {
    await TenantConnectionScope.run(pool as any, 't1', async () => {
      await run('a');
      await TenantConnectionScope.runAsPlatformAdmin(pool as any, async () => undefined);
      await run('b');
    });
    expect(pool.clients[0].bindings).toBe(2);
  });

  it('never runs a statement under another scope\'s binding when they overlap', async () => {
    await Promise.all(Array.from({ length: 40 }, (_, site) => TenantConnectionScope.run(pool as any, `s${site}`, async () => {
      await Promise.all(Array.from({ length: 6 }, async (__, i) => {
        for (let turn = 0; turn < i; turn += 1) await Promise.resolve();
        if (i % 2) await TenantConnectionScope.runAsPlatformAdmin(pool as any, () => run(`platform`));
        else await run(`s${site}`);
        if (i % 3) await TenantConnectionScope.run(pool as any, `other${site}`, () => run(`other${site}`));
      }));
    })));
    expect(pool.log).toHaveLength(40 * 10);
    for (const line of pool.log) {
      const [asked, under] = line.split('@');
      expect(under).toBe(asked === 'platform' ? 'platform' : `tenant:${asked}`);
    }
    for (const client of pool.clients) expect(client).toMatchObject({ binding: 'none', released: true });
  });

  it('does not take the connection of an open transaction', async () => {
    await TenantConnectionScope.run(pool as any, 't1', async () => {
      await run('BEGIN');
      await TenantConnectionScope.runAsPlatformAdmin(pool as any, () => run('b'));
      await run('COMMIT');
    });
    expect(pool.clients).toHaveLength(2);
    expect(pool.log).toEqual(['BEGIN@tenant:t1', 'b@platform', 'COMMIT@tenant:t1']);
  });

  it('goes back to the pool when somebody waits for one, when the outer scope gave its own up, and after a pause', async () => {
    vi.useFakeTimers();
    await TenantConnectionScope.run(pool as any, 't1', async () => {
      await run('a');
      await TenantConnectionScope.runAsPlatformAdmin(pool as any, async () => { await run('b'); pool.waitingCount = 1; });
      expect(pool.clients[0].released).toBe(true);
      pool.waitingCount = 0;

      let finish: () => void = () => undefined;
      const inner = TenantConnectionScope.runAsPlatformAdmin(pool as any, async () => { await run('c'); await new Promise<void>((done) => { finish = done; }); });
      await vi.advanceTimersByTimeAsync(0);
      await TenantConnectionScope.releaseCurrent();
      finish();
      await inner;
      expect(pool.clients[1].released).toBe(true);

      await TenantConnectionScope.runAsPlatformAdmin(pool as any, () => run('d'));
      expect(pool.clients[2].released).toBe(false);
      await vi.advanceTimersByTimeAsync(IdleTenantClient.IDLE_MS);
      expect(pool.clients[2]).toMatchObject({ released: true, binding: 'none' });
    });
  });
});
