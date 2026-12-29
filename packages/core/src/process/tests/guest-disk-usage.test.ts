import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GuestDiskUsage } from '@core/process/guest-disk-usage';

/** A plugin's disk is every file its own user owns — in its data dir and in the places anyone may write. */
describe('GuestDiskUsage', () => {
  const roots: string[] = [];
  const temp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-disk-')); roots.push(dir); return dir; };
  const uid = process.getuid?.() ?? 0;
  afterEach(() => { vi.restoreAllMocks(); while (roots.length) fs.rmSync(roots.pop() as string, { recursive: true, force: true }); });

  it('adds up the bytes and files its user owns, nested folders included', () => {
    const dir = temp();
    fs.writeFileSync(path.join(dir, 'a.bin'), Buffer.alloc(1000));
    fs.mkdirSync(path.join(dir, 'deep', 'er'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'deep', 'er', 'b.bin'), Buffer.alloc(2500));
    vi.spyOn(GuestDiskUsage, 'SHARED_DIRS', 'get').mockReturnValue([]);
    expect(GuestDiskUsage.measure(uid, [dir])).toEqual({ bytes: 3500, files: 4, exhausted: false, changed: expect.any(Boolean) });
  });

  it.runIf(process.platform === 'linux')('counts what lies under a name that is not text', () => {
    const dir = temp();
    const odd = Buffer.concat([Buffer.from(`${dir}/`), Buffer.from([0xff])]);
    fs.mkdirSync(odd);
    fs.writeFileSync(Buffer.concat([odd, Buffer.from('/big')]), Buffer.alloc(4000));
    expect(GuestDiskUsage.measure(uid, [dir])).toEqual({ bytes: 4000, files: 2, exhausted: false, changed: expect.any(Boolean) });
  });

  it('says when a directory changed as it was read', () => {
    const dir = temp();
    expect(GuestDiskUsage.measure(uid, [dir]).changed).toBe(true);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    expect(GuestDiskUsage.measure(uid, [dir]).changed).toBe(false);
  });

  it('does not count what another user owns', () => {
    const dir = temp();
    fs.writeFileSync(path.join(dir, 'a.bin'), Buffer.alloc(1000));
    vi.spyOn(GuestDiskUsage, 'SHARED_DIRS', 'get').mockReturnValue([]);
    expect(GuestDiskUsage.measure(uid + 1, [dir])).toEqual({ bytes: 0, files: 0, exhausted: false, changed: expect.any(Boolean) });
  });

  it('does not follow a symlink out of its folder', () => {
    const outside = temp();
    fs.writeFileSync(path.join(outside, 'big.bin'), Buffer.alloc(50_000));
    const dir = temp();
    fs.symlinkSync(outside, path.join(dir, 'link'));
    vi.spyOn(GuestDiskUsage, 'SHARED_DIRS', 'get').mockReturnValue([]);
    expect(GuestDiskUsage.measure(uid, [dir])).toEqual({ bytes: 0, files: 0, exhausted: false, changed: expect.any(Boolean) });
  });

});

describe('GuestDiskUsage.removeShared', () => {
  const roots: string[] = [];
  const uid = process.getuid?.() ?? 0;
  afterEach(() => { vi.restoreAllMocks(); while (roots.length) fs.rmSync(roots.pop() as string, { recursive: true, force: true }); });

  it('removes what the user left in the shared places, including folders it made, and nothing of anyone else', () => {
    const shared = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-shared-'));
    roots.push(shared);
    fs.writeFileSync(path.join(shared, 'left.bin'), Buffer.alloc(10));
    fs.mkdirSync(path.join(shared, 'its-own-dir'));
    fs.writeFileSync(path.join(shared, 'its-own-dir', 'x'), 'x');
    vi.spyOn(GuestDiskUsage, 'SHARED_DIRS', 'get').mockReturnValue([shared]);
    expect(GuestDiskUsage.removeShared(uid + 1)).toBe(0);
    expect(fs.readdirSync(shared).sort()).toEqual(['its-own-dir', 'left.bin']);
    expect(GuestDiskUsage.removeShared(uid)).toBe(2);
    expect(fs.readdirSync(shared)).toEqual([]);
  });
});

describe('GuestDiskUsage walk bounds', () => {
  const roots: string[] = [];
  const uid = process.getuid?.() ?? 0;
  afterEach(() => { vi.restoreAllMocks(); while (roots.length) fs.rmSync(roots.pop() as string, { recursive: true, force: true }); });
  const temp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-disk-')); roots.push(dir); return dir; };

  it('counts the directories its user owns, not only the files', () => {
    const dir = temp();
    for (let n = 0; n < 40; n += 1) fs.mkdirSync(path.join(dir, `d${n}`));
    vi.spyOn(GuestDiskUsage, 'SHARED_DIRS', 'get').mockReturnValue([]);
    expect(GuestDiskUsage.measure(uid, [dir]).files).toBeGreaterThanOrEqual(40);
  });

  it('never walks the shared places: what others keep there cannot stall it or be blamed on the guest', () => {
    const shared = temp();
    for (let n = 0; n < 30; n += 1) fs.writeFileSync(path.join(shared, `mine${n}`), 'x');
    vi.spyOn(GuestDiskUsage, 'SHARED_DIRS', 'get').mockReturnValue([shared]);
    expect(GuestDiskUsage.measure(uid, [], 10)).toEqual({ bytes: 0, files: 0, exhausted: false, changed: expect.any(Boolean) });
  });

  it('counts the guest temp dir it is given, and past the bound that is a breach', () => {
    const tmp = temp();
    for (let n = 0; n < 30; n += 1) fs.writeFileSync(path.join(tmp, `t${n}`), 'x');
    expect(GuestDiskUsage.measure(uid, [tmp], 10).exhausted).toBe(true);
    expect(GuestDiskUsage.measure(uid, [tmp]).files).toBe(30);
  });

  it('says so when the walk stopped at its bound instead of passing what it did not see', () => {
    const dir = temp();
    for (let n = 0; n < 30; n += 1) fs.mkdirSync(path.join(dir, `d${n}`));
    vi.spyOn(GuestDiskUsage, 'SHARED_DIRS', 'get').mockReturnValue([]);
    expect(GuestDiskUsage.measure(uid, [dir], 10).exhausted).toBe(true);
    expect(GuestDiskUsage.measure(uid, [dir]).exhausted).toBe(false);
  });
});
