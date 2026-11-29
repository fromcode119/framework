import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ExtensionScope } from '@fromcode119/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BuildSourceIdentity } from '@sources/sources/build-source-identity';
import { SourceReleaseBuilder } from '@sources/packaging/source-release-builder';

/** An earlier release is built into staging and nothing else: no row written, its checkout removed. */
describe('SourceReleaseBuilder', () => {
  const identity = BuildSourceIdentity.parse(ExtensionScope.PLUGIN, 'guestbook') as BuildSourceIdentity;
  const entry = { slug: 'guestbook', gitUrl: 'https://github.com/acme/guestbook.git', gitSecret: '' };
  let checkout = '';

  const make = (builtSlug = 'guestbook') => {
    checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'release-'));
    const provider = {
      listReleases: vi.fn(async () => ['v0.1.3', 'v0.1.2']),
      fetchRelease: vi.fn(async () => ({ directory: checkout, revision: 'abc' })),
    };
    const packageBuilder = { build: vi.fn(async () => ({ slug: builtSlug, version: '0.1.2' })) };
    const builder = new SourceReleaseBuilder(async () => entry, () => provider as any, () => 'plugins', packageBuilder as any, async () => true);
    return { builder, provider, packageBuilder };
  };

  afterEach(() => fs.rmSync(checkout, { recursive: true, force: true }));

  it('lists the releases the provider reports', async () => {
    const { builder } = make();
    await expect(builder.listReleases(identity)).resolves.toEqual(['v0.1.3', 'v0.1.2']);
  });

  it('builds the named release, answers its version and removes the checkout', async () => {
    const { builder, provider, packageBuilder } = make();
    await expect(builder.buildRelease(identity, 'v0.1.2')).resolves.toEqual({ version: '0.1.2' });
    expect(provider.fetchRelease).toHaveBeenCalledWith(expect.objectContaining({ release: 'v0.1.2', slug: 'guestbook', kind: 'plugins' }));
    expect(packageBuilder.build).toHaveBeenCalledWith(checkout, ExtensionScope.PLUGIN);
    expect(fs.existsSync(checkout)).toBe(false);
  });

  it('refuses a release that turns out to be a different extension', async () => {
    const { builder } = make('someone-else');
    await expect(builder.buildRelease(identity, 'v0.1.2')).rejects.toThrow('Release "v0.1.2" could not be built');
    expect(fs.existsSync(checkout)).toBe(false);
  });

  it('refuses a name the repository does not list as a release, such as a branch', async () => {
    const { builder, provider } = make();
    await expect(builder.buildRelease(identity, 'feature/unreviewed')).rejects.toThrow('is not a release');
    expect(provider.fetchRelease).not.toHaveBeenCalled();
  });

  it('refuses an empty release name', async () => {
    const { builder } = make();
    await expect(builder.buildRelease(identity, ' ')).rejects.toThrow('No release');
  });
});
