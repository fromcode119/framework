import { afterEach, describe, expect, it } from 'vitest';
import { RequestContextUtils } from '@core/context/request-context';
import { SiteKey } from '@core/tenant/site-key';
import { TenantMode } from '@core/tenant/tenant-mode';

/** One `_system_meta`, read the way row-level security reads it: only the rows of the bound site. */
class MetaTable {
  readonly rows: Array<{ key: string; value: string; tenantId: string | null }> = [];
  private get site(): string | null { return RequestContextUtils.getTenantId() ?? null; }
  private own(key: string) { return this.rows.find((row) => row.key === key && row.tenantId === this.site) ?? null; }
  async findOne(_table: string, where: { key: string }) { return this.own(where.key); }
  async insert(_table: string, row: { key: string; value: string }) {
    if (this.own(row.key)) throw new Error('duplicate key');
    this.rows.push({ ...row, tenantId: this.site });
  }
}

describe('a site\'s permanent key', () => {
  const onSite = <T>(tenantId: string, work: () => Promise<T>) => RequestContextUtils.storage.run({ tenantId } as any, work);
  const sitesOn = () => TenantMode.configure({ tenantCount: 2, dialect: 'postgres', isolationSupported: true });
  afterEach(() => TenantMode.reset());

  it('is the same before and after a second site is added', async () => {
    const meta = new MetaTable();
    const before = await SiteKey.current(meta as any);
    expect(before).toBeTruthy();

    // Adoption: the deployment's settings are copied to its first site.
    meta.rows.push({ ...meta.rows[0], tenantId: 'shop' });
    sitesOn();

    expect(await onSite('shop', () => SiteKey.current(meta as any))).toBe(before);
    expect(await onSite('second', () => SiteKey.current(meta as any))).not.toBe(before);
  });

  it('gives two first callers one key', async () => {
    const meta = new MetaTable();
    const keys = await Promise.all([SiteKey.current(meta as any), SiteKey.current(meta as any)]);
    expect(keys[0]).toBe(keys[1]);
    expect(meta.rows).toHaveLength(1);
  });

  it('is null where sites are on and none is bound', async () => {
    sitesOn();
    const meta = new MetaTable();
    expect(await SiteKey.current(meta as any)).toBeNull();
    expect(meta.rows).toHaveLength(0);
  });
});
