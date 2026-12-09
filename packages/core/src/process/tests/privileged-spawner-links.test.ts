import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { PrivilegedSpawner } from '@core/process/privileged-spawner';

/**
 * The spawner runs as root and makes directories a guest's user then uses. A guest controls a parent of one, so
 * a link it plants there must never make root change what the link points at.
 */
describe('PrivilegedSpawner directories', () => {
  const roots: string[] = [];
  const temp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-spawner-')); roots.push(dir); return dir; };
  const uid = process.getuid?.() ?? 0;
  const gid = process.getgid?.() ?? 0;
  const own = (dir: string, mode: number, warnings: string[]) => (PrivilegedSpawner as unknown as { own: (d: string, u: number, g: number, m: number, w: string[]) => void }).own(dir, uid, gid, mode, warnings);
  afterEach(() => { while (roots.length) fs.rmSync(roots.pop() as string, { recursive: true, force: true }); });

  it('does not change the mode of what a link in place of the directory points at', () => {
    const base = temp();
    const victim = path.join(base, 'victim');
    fs.mkdirSync(victim, { mode: 0o755 });
    fs.chmodSync(victim, 0o755);
    const link = path.join(base, 'host');
    fs.symlinkSync(victim, link);
    const warnings: string[] = [];
    try { own(link, 0o710, warnings); } catch { /* refusing is the right answer */ }
    expect(fs.statSync(victim).mode & 0o7777).toBe(0o755);
  });

  it('creates nothing through a link in the path of the directory', () => {
    const base = temp();
    const victim = path.join(base, 'victim');
    fs.mkdirSync(victim);
    const data = path.join(base, 'data');
    fs.symlinkSync(victim, data);
    try { own(path.join(data, 'state'), 0o700, []); } catch { /* refusing is the right answer */ }
    expect(fs.existsSync(path.join(victim, 'state'))).toBe(false);
  });

  it('still makes an ordinary directory, owned and moded', () => {
    const base = temp();
    const warnings: string[] = [];
    own(path.join(base, 'a', 'b'), 0o700, warnings);
    expect(fs.statSync(path.join(base, 'a', 'b')).mode & 0o7777).toBe(0o700);
    expect(warnings).toEqual([]);
  });

  it('makes the shared places root:app-group 1770 and ignores a missing one', () => {
    if (process.getuid?.() !== 0) return;
    const base = temp();
    const shared = path.join(base, 'shared');
    fs.mkdirSync(shared, { mode: 0o777 });
    fs.chmodSync(shared, 0o1777);
    const victim = path.join(base, 'victim');
    fs.mkdirSync(victim, { mode: 0o755 });
    fs.symlinkSync(victim, path.join(base, 'link'));
    PrivilegedSpawner.restrictSharedDirs(1000, [shared, path.join(base, 'absent')]);
    expect(fs.statSync(shared).mode & 0o7777).toBe(0o1770);
    expect(fs.statSync(shared).gid).toBe(1000);
    expect(fs.statSync(victim).mode & 0o7777).toBe(0o755);
  });

  it.skipIf(process.getuid?.() !== 0)('a guest user cannot create a file in a shared dir after it is restricted', () => {
    const base = temp();
    fs.chmodSync(base, 0o755);
    const shared = path.join(base, 'shared');
    fs.mkdirSync(shared);
    fs.chmodSync(shared, 0o1777);
    PrivilegedSpawner.restrictSharedDirs(1000, [shared]);
    const guest = spawnSync('/bin/sh', ['-c', `echo x > ${shared}/guest-file`], { uid: 20511, gid: 20511 });
    expect(guest.status).not.toBe(0);
    expect(fs.existsSync(path.join(shared, 'guest-file'))).toBe(false);
    // The app (its own gid) still writes there: its caches, the native renderer's directory.
    const app = spawnSync('/bin/sh', ['-c', `mkdir ${shared}/fromcode-native-1000 && echo x > ${shared}/app-file`], { uid: 1000, gid: 1000 });
    expect(app.status).toBe(0);
    expect(fs.existsSync(path.join(shared, 'fromcode-native-1000'))).toBe(true);
    // A guest cannot read a world-readable file below it by guessing the path (another site's program), nor list the place.
    const program = path.join(shared, 'fromcode-native-1000', 'program.json');
    spawnSync('/bin/sh', ['-c', `chmod 711 ${shared}/fromcode-native-1000 && echo '{}' > ${program} && chmod 644 ${program}`], { uid: 1000, gid: 1000 });
    expect(spawnSync('/bin/cat', [program], { uid: 20511, gid: 20511 }).status).not.toBe(0);
    expect(spawnSync('/bin/ls', [shared], { uid: 20511, gid: 20511 }).status).not.toBe(0);
  });

  it('refuses to start guests when a shared dir is a link, and changes nothing the link points at', () => {
    const base = temp();
    const victim = path.join(base, 'victim');
    fs.mkdirSync(victim, { mode: 0o755 });
    fs.chmodSync(victim, 0o755);
    const link = path.join(base, 'tmp-link');
    fs.symlinkSync(victim, link);
    expect(() => PrivilegedSpawner.restrictSharedDirs(gid, [link])).toThrow(/will not start guests.*ELOOP|will not start guests.*ENOTDIR/s);
    expect(fs.statSync(victim).mode & 0o7777).toBe(0o755);
  });

  it('refuses to start guests when a shared dir cannot be given the intended owner and mode', () => {
    if (process.getuid?.() === 0) return; // root can always chown; the failure needs a user that cannot
    const base = temp();
    const shared = path.join(base, 'shared');
    fs.mkdirSync(shared);
    expect(() => PrivilegedSpawner.restrictSharedDirs(gid, [shared])).toThrow(/will not start guests/);
  });

  it('a directory that is not there is nothing to close', () => {
    expect(() => PrivilegedSpawner.restrictSharedDirs(gid, [path.join(temp(), 'absent')])).not.toThrow();
  });

  it('refuses an app group that is not a non-negative integer', () => {
    expect(() => PrivilegedSpawner.restrictSharedDirs(-1, [])).toThrow(/not a group id/);
    expect(() => PrivilegedSpawner.restrictSharedDirs(Number.NaN, [])).toThrow(/not a group id/);
    expect(() => PrivilegedSpawner.restrictSharedDirs(1.5, [])).toThrow(/not a group id/);
  });
});
