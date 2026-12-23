import { generateKeyPairSync, sign } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OwnCopyDesk } from '@core/tenant/own-copy/own-copy-desk';
import { OwnCopyRecord } from '@core/tenant/own-copy/own-copy-record';
import { OwnCopyStatus } from '@core/tenant/own-copy/own-copy-status';
import { OwnCopyContents } from '@core/tenant/own-copy/own-copy-contents';
import { OwnCopyFirstStart } from '@core/tenant/own-copy/own-copy-first-start';
import { PluginHeldReason } from '@core/plugin/services/enums/plugin-held-reason.enum';

/** One workspace's meta rows, the way the database keeps them. */
class Meta {
  readonly rows = new Map<string, string>();
  readonly db = {
    withTenant: (_id: string, work: () => unknown) => work(),
    findOne: async (_table: string, where: { key: string }) => (this.rows.has(where.key) ? { value: this.rows.get(where.key) } : null),
    insert: async (_table: string, row: { key: string; value: string }) => { this.rows.set(row.key, row.value); },
    update: async (_table: string, where: { key: string }, row: { value: string }) => { this.rows.set(where.key, row.value); },
    find: async () => [{ plugin_slug: 'diary', state: 'active' }],
  };
}

describe('OwnCopyDesk', () => {
  const keys = generateKeyPairSync('ed25519');
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const licence = (hosts: string[]): string => {
    const body = Buffer.from(JSON.stringify({ lid: 'A1', product: 'copy', hosts, extensions: {} }));
    return `LIC1.${body.toString('base64url')}.${sign(null, body, keys.privateKey).toString('base64url')}`;
  };
  let meta: Meta;
  let desk: OwnCopyDesk;

  beforeEach(() => {
    meta = new Meta();
    meta.rows.set('workspace_sale', JSON.stringify({ sellerSiteId: 'shop', ownerUserId: 'u1' }));
    const plugins = new Map([['diary', { manifest: { slug: 'diary', name: 'Diary', version: '1.2.0', keyWhenHandedOver: true } }]]);
    desk = new OwnCopyDesk({ db: meta.db, plugins } as never);
  });

  it('is refused to a site that did not sell the workspace', async () => {
    await expect(desk.extensions('other', 'w1')).rejects.toThrow('did not sell');
    await expect(desk.handOver('other', 'w1', { host: 'a.co.uk', licence: licence(['a.co.uk']), product: 'copy', publicKey })).rejects.toThrow('did not sell');
  });

  it('tells the seller what needs a key', async () => {
    expect(await desk.extensions('shop', 'w1')).toEqual([{ slug: 'diary', name: 'Diary', version: '1.2.0', needsKey: true }]);
  });

  it('refuses a key for another address, and something that is no address', async () => {
    OwnCopyDesk.usePacker({ pack: vi.fn(), remove: vi.fn() });
    await expect(desk.handOver('shop', 'w1', { host: 'b.co.uk', licence: licence(['a.co.uk']), product: 'copy', publicKey })).rejects.toThrow('does not cover');
    await expect(desk.handOver('shop', 'w1', { host: '../etc', licence: licence(['a.co.uk']), product: 'copy', publicKey })).rejects.toThrow('not a web address');
  });

  it('builds once, and gives the file only for the newest link, within the hour', async () => {
    const pack = vi.fn(async () => ({ file: 'a.tar.gz', bytes: 9 }));
    OwnCopyDesk.usePacker({ pack, remove: vi.fn() });
    const order = { host: 'https://www.a.co.uk/', licence: licence(['a.co.uk']), product: 'copy', publicKey };
    const [first] = [await desk.handOver('shop', 'w1', order)];
    expect(first.host).toBe('a.co.uk');
    await vi.waitFor(async () => expect((await desk.state('w1')).status).toBe(OwnCopyStatus.READY));
    expect(pack).toHaveBeenCalledTimes(1);

    const record = new OwnCopyRecord(meta.db, 'w1');
    const old = await record.openLink(1000);
    const key = await record.openLink(1000);
    expect(await record.fileFor(old, 2000)).toBeNull();
    expect(await record.fileFor(key, 2000)).toBe('a.tar.gz');
    // The row names a file in the workspace's own folder, whatever is written in it.
    await record.write({ file: '/etc/../etc/passwd' });
    expect(await record.fileFor(key, 2000)).toBe('passwd');
    expect(await record.fileFor(key, 1000 + OwnCopyRecord.LINK_MS + 1)).toBeNull();
    expect(await record.fileFor('', 2000)).toBeNull();
  });

  it('says so when the package could not be built', async () => {
    OwnCopyDesk.usePacker({ pack: async () => { throw new Error('disk full'); }, remove: vi.fn() });
    await desk.handOver('shop', 'w1', { host: 'a.co.uk', licence: licence(['a.co.uk']), product: 'copy', publicKey });
    await vi.waitFor(async () => expect((await desk.state('w1')).status).toBe(OwnCopyStatus.FAILED));
  });
});

describe('OwnCopyFirstStart', () => {
  afterEach(() => vi.restoreAllMocks());

  it('switches on only what came in the package, and only once', async () => {
    const contents = { plugins: ['diary'], host: 'a.co.uk', archive: '', passphrase: '' };
    const read = vi.spyOn(OwnCopyContents, 'read').mockReturnValue(contents);
    const write = vi.spyOn(OwnCopyContents, 'write').mockImplementation(() => undefined);
    const held = (slug: string) => ({ manifest: { slug, version: '1.0.0' }, heldReason: PluginHeldReason.AWAITING_APPROVAL });
    const manager = { getPlugins: () => [held('diary'), held('stranger')] as never[], enable: vi.fn(async () => undefined) };

    await OwnCopyFirstStart.run(manager);
    expect(manager.enable.mock.calls.map(([slug]: unknown[]) => slug)).toEqual(['diary']);
    expect(write).toHaveBeenCalledWith({ ...contents, pluginsOn: true });

    read.mockReturnValue({ ...contents, pluginsOn: true });
    manager.enable.mockClear();
    await OwnCopyFirstStart.run(manager);
    expect(manager.enable).not.toHaveBeenCalled();
  });
});
