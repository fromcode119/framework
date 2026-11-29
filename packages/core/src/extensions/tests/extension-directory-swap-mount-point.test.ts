import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as os from 'os';
import * as path from 'path';

const busy = { path: '' };
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  const renameSync = (from: import('fs').PathLike, to: import('fs').PathLike) => {
    if (busy.path && from === busy.path) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    return actual.renameSync(from, to);
  };
  return { ...actual, default: { ...actual, renameSync }, renameSync };
});

import * as fs from 'fs';
import { ExtensionDirectorySwap } from '@core/extensions/extension-directory-swap';

/** A bind-mounted extension directory cannot be renamed (EBUSY); it is replaced in place instead. */
describe('ExtensionDirectorySwap on a mount point', () => {
  let root = '';
  const target = () => path.join(root, 'shop');
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-swap-mount-')); busy.path = target(); });
  afterEach(() => { busy.path = ''; fs.rmSync(root, { recursive: true, force: true }); });

  it('replaces its contents and leaves no staging directory behind', async () => {
    fs.mkdirSync(target());
    fs.writeFileSync(path.join(target(), 'manifest.json'), 'old');
    fs.writeFileSync(path.join(target(), 'stale.js'), 'old');
    await ExtensionDirectorySwap.replace(target(), async (staging) => { fs.writeFileSync(path.join(staging, 'manifest.json'), 'new'); });
    expect(fs.readdirSync(target())).toEqual(['manifest.json']);
    expect(fs.readFileSync(path.join(target(), 'manifest.json'), 'utf8')).toBe('new');
    expect(fs.readdirSync(root)).toEqual(['shop']);
  });
});
