import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PluginSeedStager } from '@extension-builder/pack/plugin-seed-stager';
import { PackCleaner } from '@extension-builder/pack/pack-cleaner';

describe('PluginSeedStager', () => {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

  function packDirWith(manifest: Record<string, unknown>, files: Record<string, string> = {}): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-'));
    made.push(dir);
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body);
    return dir;
  }
  const manifestOf = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

  const SEED = [
    "import type { IDatabaseManager } from '@fromcode119/sdk/database';",
    'export class Seed {',
    "  private static readonly ROWS = ['one', 'two'];",
    '  static async seed(db: IDatabaseManager): Promise<void> {',
    "    for (const name of Seed.ROWS) await db.insert('@x/rows', { name });",
    '  }',
    '}',
  ].join('\n');

  it('compiles the declared seed, points the packed manifest at it, and the seed survives cleaning', async () => {
    const dir = packDirWith({ slug: 'x', seeds: 'seed.ts' }, { 'seed.ts': SEED });
    expect((await PluginSeedStager.stage(dir)).failed).toBe(false);
    PackCleaner.clean(dir);

    expect(manifestOf(dir).seeds).toBe('seed.js');
    expect(fs.existsSync(path.join(dir, 'seed.ts'))).toBe(false);
    const inserted: unknown[] = [];
    const loaded = require(path.join(dir, 'seed.js'));
    await loaded.Seed.seed({ insert: async (_table: string, row: unknown) => { inserted.push(row); } });
    expect(inserted).toEqual([{ name: 'one' }, { name: 'two' }]);
  });

  it('leaves a plugin without a seed, or with a compiled one, as it is', async () => {
    const none = packDirWith({ slug: 'x' });
    expect((await PluginSeedStager.stage(none)).skippedReason).toBeTruthy();
    const built = packDirWith({ slug: 'x', seeds: 'seed.js' }, { 'seed.js': 'module.exports = {};' });
    expect((await PluginSeedStager.stage(built)).skippedReason).toBeTruthy();
    expect(manifestOf(built).seeds).toBe('seed.js');
  });

  it('fails the pack when the declared seed does not exist', async () => {
    const dir = packDirWith({ slug: 'x', seeds: 'seed.ts' });
    expect((await PluginSeedStager.stage(dir)).failed).toBe(true);
  });

  it('keeps a seed in a sub-folder where it is', () => {
    expect(PluginSeedStager.artifactFor('data/seed.ts')).toBe('data/seed.js');
  });
});
