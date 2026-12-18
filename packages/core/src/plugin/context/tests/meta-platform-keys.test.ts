import { describe, expect, it, vi } from 'vitest';
import { MetaContextProxy } from '@core/plugin/context/meta';
import { RequestContextUtils } from '@core/context/request-context';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * Who sold a workspace and the plan it granted decide what the workspace may use of the selling site, so
 * a plugin running in the workspace must not be able to write them through `context.meta`.
 */
describe('context.meta and the rows only the platform writes', () => {
  const meta = () => {
    const db = { findOne: vi.fn(async () => null), insert: vi.fn(async () => null), update: vi.fn(async () => null) };
    return { db, proxy: MetaContextProxy.createMetaProxy({ db } as any) };
  };

  it('refuses to write the sale or the plan of a workspace', async () => {
    const { db, proxy } = meta();
    await RequestContextUtils.storage.run({ tenantId: 'lena' }, async () => {
      for (const key of [WorkspaceSale.SALE_KEY, WorkspaceSale.PLAN_KEY]) {
        await expect(proxy.set(key, '{"sellerSiteId":"other"}')).rejects.toThrow(/only the platform/);
        await expect(proxy.advanceCounter(key)).rejects.toThrow(/only the platform/);
      }
    });
    expect(db.insert).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });

  it('still writes a plugin’s own keys', async () => {
    const { db, proxy } = meta();
    await RequestContextUtils.storage.run({ tenantId: 'lena' }, () => proxy.set('some-plugin:counter', '3'));
    expect(db.insert).toHaveBeenCalledTimes(1);
  });
});
