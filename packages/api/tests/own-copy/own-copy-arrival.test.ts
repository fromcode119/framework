import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OwnCopyContents, WorkspaceSale } from '@fromcode119/core';
import { OwnCopyArrival } from '@api/services/own-copy/own-copy-arrival';

describe('OwnCopyArrival', () => {
  const contents = { plugins: ['a'], host: 'shop.test', archive: 'tenants/x.tar.gz', passphrase: 'p', pluginsOn: true };
  let users: number;
  let count: number;
  const hooks = { on: vi.fn() };
  const executeImport = vi.fn(async () => { count = 1; return { totalRows: 9, tenant: { id: 'shop' } }; });
  const start = vi.fn(async () => true);
  const afterSiteAdded = vi.fn(async () => null);
  const arrival = (): OwnCopyArrival => new OwnCopyArrival(
    { db: { count: async () => users }, hooks } as never, { siteCount: async () => count, executeImport } as never, { afterSiteAdded } as never, { start },
  );
  let write: ReturnType<typeof vi.spyOn>;
  let end: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    users = 1; count = 0;
    vi.clearAllMocks();
    vi.spyOn(OwnCopyContents, 'read').mockReturnValue(contents);
    end = vi.spyOn(WorkspaceSale, 'end').mockResolvedValue(undefined);
    write = vi.spyOn(OwnCopyContents, 'write').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('puts the site in place as the live one of its address, and forgets what opened the archive', async () => {
    expect(await arrival().run()).toBe(true);
    expect(executeImport).toHaveBeenCalledWith(expect.stringContaining('tenants/x.tar.gz'), { primaryHost: 'shop.test', hostAliases: ['www.shop.test'], environment: 'production', visibility: 'public', consolePath: '/admin' }, expect.anything(), 'p');
    expect(write).toHaveBeenCalledWith({ ...contents, archive: '', passphrase: '' });
    expect(end).toHaveBeenCalledWith(expect.anything(), 'shop');
    expect(start).toHaveBeenCalledWith(['shop.test', 'www.shop.test'], 'shop');
    expect(afterSiteAdded).toHaveBeenCalled();
  });

  it('waits for the first account, and never adds a second site', async () => {
    users = 0;
    expect(await arrival().run()).toBe(false);
    users = 1; count = 1;
    expect(await arrival().run()).toBe(false);
    expect(executeImport).not.toHaveBeenCalled();
  });

  it('keeps the archive for the next start when the import fails', async () => {
    executeImport.mockRejectedValueOnce(new Error('no'));
    expect(await arrival().run()).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });

  it('starts when the setup ends', async () => {
    users = 0;
    arrival().watch();
    await vi.waitFor(() => expect(hooks.on).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    users = 1;
    hooks.on.mock.calls[0][1]({ keys: ['setup_completed'] });
    await vi.waitFor(() => expect(executeImport).toHaveBeenCalledTimes(1));
  });
});
