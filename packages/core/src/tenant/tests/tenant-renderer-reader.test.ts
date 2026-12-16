import { describe, expect, it } from 'vitest';
import { SystemConstants } from '@core/constants/system.constants';
import { TenantRendererReader } from '@core/tenant/tenant-renderer-reader';

/** A database whose rows are per site, readable only inside that site's scope. */
class FakeDb {
  scope = '';
  constructor(private readonly rows: Record<string, string>) {}
  async withTenant<T>(siteId: string, fn: () => Promise<T>): Promise<T> {
    this.scope = siteId;
    try { return await fn(); } finally { this.scope = ''; }
  }
  async findOne(_table: string, where: { key: string; tenant_id: string }): Promise<{ value: string } | null> {
    if (where.key !== SystemConstants.META_KEY.SSR_RENDERER || where.tenant_id !== this.scope) return null;
    return this.rows[where.tenant_id] === undefined ? null : { value: this.rows[where.tenant_id] };
  }
}

describe('TenantRendererReader', () => {
  it("answers each site's own value, read in its own scope", async () => {
    const reader = new TenantRendererReader(new FakeDb({ a: 'node', b: 'compare', c: 'native' }));
    expect(await reader.read(['a', 'b', 'c'])).toEqual({ a: 'node', b: 'compare', c: 'native' });
  });

  it("gives a site that saved nothing, or something nobody recognises, the setting's declared default", async () => {
    const reader = new TenantRendererReader(new FakeDb({ b: 'bogus' }));
    expect(await reader.read(['a', 'b'])).toEqual({ a: SystemConstants.SSR_RENDERER_DEFAULT, b: SystemConstants.SSR_RENDERER_DEFAULT });
  });
});
