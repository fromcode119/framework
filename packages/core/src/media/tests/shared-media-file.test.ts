import { describe, expect, it, vi } from 'vitest';
import { SystemConstants } from '@core/constants/system.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { SharedMediaFile } from '@core/media/shared-media-file';

/** The shared directory is read by every site, so deleting from it needs more than a file name. */
describe('SharedMediaFile', () => {
  const release = async (siteId: string, rows: Array<Record<string, string>>) => {
    const storage = { removeShared: vi.fn(async () => undefined) };
    const db = {
      withPlatformAdmin: async (fn: () => Promise<unknown>) => fn(),
      find: async (table: string, options: any) => (table === SystemConstants.TABLE.TENANTS
        ? [{ id: 'first' }]
        : rows.filter((row) => Object.entries(options.where).every(([key, value]: [string, any]) => value.in.includes(row[key])))),
    };
    await RequestContextUtils.storage.run({ tenantId: siteId } as any, () => SharedMediaFile.release(db, storage, 'old.jpg', 'public'));
    return storage.removeShared.mock.calls.length;
  };

  it('removes a file of the oldest site that no other site refers to', async () => {
    expect(await release('first', [{ path: 'old.jpg', tenantId: 'first' }])).toBe(1);
  });

  it('leaves it for a later site, whatever its own row says', async () => {
    expect(await release('second', [{ path: 'old.jpg', tenantId: 'second' }])).toBe(0);
  });

  it('leaves it when another site refers to it, as original or as variant', async () => {
    expect(await release('first', [{ path: '/uploads/old.jpg', tenantId: 'second' }])).toBe(0);
    expect(await release('first', [{ path: 'old.jpg', tenantId: 'second' }])).toBe(0);
    expect(await release('first', [{ optimizedPath: 'old.jpg', tenantId: 'second' }])).toBe(0);
  });
});
