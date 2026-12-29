import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { GuestProcessLauncher } from '@core/process/guest-process-launcher';
import { INativeGuestSpec } from '@core/process/interfaces/native-guest-spec.interface';

describe('a native guest\'s files', () => {
  const dirs: string[] = [];
  const temp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-native-files-')); dirs.push(dir); return dir; };
  afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop() as string, { recursive: true, force: true }); });
  const spec = (files: INativeGuestSpec['files']): INativeGuestSpec => ({ id: 'program-x', executable: '/bin/true', args: ['serve', '{hostDir}/no-templates', '--program', '{hostDir}/program.json', '--listen', 'unix:{socketDir}/s'], cwd: '/', identity: null, writableDirs: [], files });

  it('links to what the platform shares, in place of whatever was there', () => {
    const [shared, host] = [temp(), temp()];
    fs.writeFileSync(path.join(shared, 'library'), 'x');
    fs.mkdirSync(path.join(host, 'node_modules'));
    GuestProcessLauncher.installFiles(spec([{ name: 'node_modules', linkTo: shared }]), host, '/run/g/guest');
    expect(fs.readlinkSync(path.join(host, 'node_modules'))).toBe(shared);
    expect(fs.readFileSync(path.join(shared, 'library'), 'utf8')).toBe('x');
  });

  it('are copied into the guest\'s own directory, and the arguments point there', () => {
    const source = temp();
    const host = temp();
    fs.writeFileSync(path.join(source, 'program.json'), '{"a":1}', { mode: 0o600 });
    fs.writeFileSync(path.join(source, 'program.json.idx'), 'index');
    const files = [{ from: path.join(source, 'program.json'), name: 'program.json' }, { from: path.join(source, 'program.json.idx'), name: 'program.json.idx' }];
    GuestProcessLauncher.installFiles(spec(files), host);
    expect(fs.readFileSync(path.join(host, 'program.json'), 'utf8')).toBe('{"a":1}');
    expect(fs.readFileSync(path.join(host, 'program.json.idx'), 'utf8')).toBe('index');
    expect(fs.statSync(path.join(host, 'program.json')).mode & 0o777).toBe(0o644);
    expect(GuestProcessLauncher.nativeArgsFor(spec(files), '/run/g/guest', host)).toEqual(['serve', `${host}/no-templates`, '--program', `${host}/program.json`, '--listen', 'unix:/run/g/guest/s']);
  });

  it('copy a directory tree, with fresh modes and without following a link inside it', () => {
    const source = temp();
    const host = temp();
    fs.mkdirSync(path.join(source, 'program.data', 'src'), { recursive: true });
    fs.writeFileSync(path.join(source, 'program.data', 'src', '0.js'), 'x', { mode: 0o600 });
    fs.symlinkSync('/etc/hostname', path.join(source, 'program.data', 'link'));
    GuestProcessLauncher.installFiles(spec([{ from: path.join(source, 'program.data'), name: 'program.data' }]), host);
    expect(fs.readFileSync(path.join(host, 'program.data', 'src', '0.js'), 'utf8')).toBe('x');
    expect(fs.statSync(path.join(host, 'program.data', 'src', '0.js')).mode & 0o777).toBe(0o644);
    expect(fs.statSync(path.join(host, 'program.data', 'src')).mode & 0o777).toBe(0o755);
    expect(fs.existsSync(path.join(host, 'program.data', 'link'))).toBe(false);
  });

  it('refuse a name that is a path, so nothing is written outside the directory', () => {
    const host = temp();
    expect(() => GuestProcessLauncher.installFiles(spec([{ from: '/etc/hostname', name: '../escape' }]), host)).toThrow(/plain name/);
    expect(() => GuestProcessLauncher.installFiles(spec([{ from: '/etc/hostname', name: 'a/b' }]), host)).toThrow(/plain name/);
  });

  it('write through a planted link by replacing it, never following it', () => {
    const host = temp();
    const victim = path.join(temp(), 'victim');
    fs.writeFileSync(victim, 'untouched');
    fs.symlinkSync(victim, path.join(host, 'program.json'));
    const source = temp();
    fs.writeFileSync(path.join(source, 'program.json'), 'new');
    GuestProcessLauncher.installFiles(spec([{ from: path.join(source, 'program.json'), name: 'program.json' }]), host);
    expect(fs.readFileSync(victim, 'utf8')).toBe('untouched');
    expect(fs.lstatSync(path.join(host, 'program.json')).isSymbolicLink()).toBe(false);
    expect(fs.readFileSync(path.join(host, 'program.json'), 'utf8')).toBe('new');
  });

  it('only use a directory that is a real one of this user at 0700', () => {
    const base = temp();
    const made = GuestProcessLauncher.ownDirectory(path.join(base, 'fromcode-guest'));
    expect(fs.statSync(made).mode & 0o777).toBe(0o700);
    expect(GuestProcessLauncher.ownDirectory(made)).toBe(made);
    const target = temp();
    fs.symlinkSync(target, path.join(base, 'linked'));
    expect(() => GuestProcessLauncher.ownDirectory(path.join(base, 'linked'))).toThrow(/refusing/);
    const open = path.join(base, 'open');
    fs.mkdirSync(open, { mode: 0o755 });
    fs.chmodSync(open, 0o755);
    expect(() => GuestProcessLauncher.ownDirectory(open)).toThrow(/refusing/);
    if (process.getuid?.() === 0) {
      const foreign = path.join(base, 'foreign');
      fs.mkdirSync(foreign, { mode: 0o700 });
      fs.chownSync(foreign, 1234, 1234);
      expect(() => GuestProcessLauncher.ownDirectory(foreign)).toThrow(/refusing/);
    }
  });
});
