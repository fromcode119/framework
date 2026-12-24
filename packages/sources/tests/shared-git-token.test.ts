import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExtensionScope } from '@fromcode119/core';
import { BuildSourceIdentity } from '@sources/sources/build-source-identity';
import { BuildSourceService } from '@sources/sources/build-source-service';
import { SharedGitTokenService } from '@sources/sources/shared-git-token-service';
import { SharedGitTokenStore } from '@sources/sources/shared-git-token-store';

/** One token for every source: who uses it, and which sources may give up their own for it. */
describe('the shared git token', () => {
  const META = '_system_meta';
  let meta: any;
  let rows: any[];
  let readable: (location: string, secret: string) => boolean;
  let store: SharedGitTokenStore;
  let sources: BuildSourceService;
  let service: SharedGitTokenService;

  const one = (slug: string): BuildSourceIdentity => BuildSourceIdentity.parse(ExtensionScope.PLUGIN, slug);
  const input = (over: Record<string, unknown> = {}): any => ({ token: '', fromSource: null, useEverywhere: false, ...over });

  beforeEach(() => {
    meta = null;
    rows = [
      { slug: 'alpha', type: 'plugin', branch: 'main', git_url: 'https://github.com/o/alpha.git', git_secret: 'enc:own-a' },
      { slug: 'beta', type: 'plugin', branch: 'main', git_url: 'https://github.com/o/beta.git', git_secret: 'enc:own-b' },
      { slug: 'gamma', type: 'plugin', branch: 'main', git_url: 'https://github.com/o/gamma.git', git_secret: '' },
    ];
    readable = () => true;
    const db = {
      withPlatformAdmin: (run: () => Promise<unknown>) => run(),
      find: vi.fn(async () => rows),
      findOne: vi.fn(async (table: string, where: any) => (table === META ? meta : rows.find((row) => row.slug === where.slug) ?? null)),
      insert: vi.fn(async (_table: string, row: any) => { meta = row; }),
      update: vi.fn(async (table: string, where: any, data: any) => {
        Object.assign(table === META ? meta : rows.find((row) => row.slug === where.slug), data);
      }),
    };
    const secrets: any = { encrypt: (v: string) => `enc:${v}`, decrypt: (v: string) => String(v || '').replace('enc:', '') };
    store = new SharedGitTokenStore(db, secrets);
    sources = new BuildSourceService(db, secrets, store);
    const provider: any = { headRevision: async ({ location, secret }: any) => (readable(location, secret) ? 'sha' : null) };
    service = new SharedGitTokenService(store, sources, () => provider);
  });

  it('is stored encrypted and answers only that it is stored', async () => {
    expect(await service.save(input({ token: 'pasted' }))).toEqual({ stored: true, kept: [] });
    expect(meta).toMatchObject({ tenant_id: null, value: 'enc:pasted' });
  });

  it('is what a source without its own token is read with, and only that source', async () => {
    await service.save(input({ token: 'pasted' }));

    expect((await sources.listRawSources()).map((row) => row.gitSecret)).toEqual(['own-a', 'own-b', 'pasted']);
    expect((await sources.listSanitizedSources()).map((row) => row.usesSharedToken)).toEqual([false, false, true]);
  });

  it('can be taken from a source that holds one, and refused from one that does not', async () => {
    await service.save(input({ fromSource: one('beta') }));
    expect(await store.read()).toBe('own-b');

    await expect(service.save(input({ fromSource: one('gamma') }))).rejects.toThrow(/no token of its own/);
  });

  it('refuses to save nothing', async () => {
    await expect(service.save(input({ useEverywhere: true }))).rejects.toThrow(/Paste a token/);
  });

  it('replaces only the tokens of sources it can read, and names the rest', async () => {
    readable = (location) => !location.includes('beta');

    expect(await service.save(input({ token: 'pasted', useEverywhere: true }))).toEqual({ stored: true, kept: ['plugin/beta'] });
    expect(rows.map((row) => row.git_secret)).toEqual(['', 'enc:own-b', '']);
  });

  it('is gone after it is removed', async () => {
    await service.save(input({ token: 'pasted' }));

    expect(await service.remove()).toEqual({ stored: false });
    expect(await store.read()).toBe('');
  });
});
