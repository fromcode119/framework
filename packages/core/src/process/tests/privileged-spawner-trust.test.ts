import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { PrivilegedSpawner } from '@core/process/privileged-spawner';
import { SpawnerTrust } from '@core/process/spawner-trust';
import { IMessagePort } from '@core/process/interfaces/message-port.interface';

/**
 * The spawner is root and takes orders from the app, which is not: an order that names a user, a directory to own
 * or a directory to start in is checked against what the spawner is configured with.
 */
describe('PrivilegedSpawner trusts nothing an order names', () => {
  const roots: string[] = [];
  const temp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-trust-')); roots.push(dir); return dir; };
  afterEach(() => { while (roots.length) fs.rmSync(roots.pop() as string, { recursive: true, force: true }); });

  const port = { on: () => undefined, send: () => undefined, close: () => undefined } as unknown as IMessagePort;
  const spawner = (dataRoot: string, cwdRoot: string, runtime: string) => new PrivilegedSpawner(port, runtime, false, undefined, new SpawnerTrust([dataRoot], [cwdRoot]));
  const prepare = (s: PrivilegedSpawner, args: Record<string, unknown>) => (s as unknown as { prepare: (a: unknown) => unknown }).prepare({ id: 'plugin-x.1', appUid: 1000, appGid: 1000, writableDirs: [], ...args });

  const setup = () => {
    const base = temp();
    const data = path.join(base, 'data');
    fs.mkdirSync(data);
    return { base, data, s: spawner(data, base, path.join(base, 'run')) };
  };
  const good = { uid: 20001, gid: 20001 };

  it('refuses a user or group outside the guest range, root, and the app', () => {
    const { s } = setup();
    for (const identity of [{ uid: 0, gid: 0 }, { uid: 1000, gid: 1000 }, { uid: 19999, gid: 19999 }, { uid: 22000, gid: 22000 }, { uid: 20001, gid: 0 }, { uid: 20001, gid: 20002 }, { uid: Number.NaN, gid: Number.NaN }]) {
      expect(() => prepare(s, { identity }), JSON.stringify(identity)).toThrow(/spawner: refusing/);
    }
    expect(() => prepare(s, { identity: good, appUid: 20001, appGid: 20001 })).toThrow(/refusing app id/);
    expect(() => prepare(s, { identity: good, appUid: 0, appGid: 0 })).toThrow(/refusing app id/);
  });

  it('refuses a writable directory outside the configured data root, however it is spelled', () => {
    const { base, data, s } = setup();
    const victim = path.join(base, 'victim');
    fs.mkdirSync(victim, { mode: 0o755 });
    for (const dir of ['/etc', victim, path.join(data, '..', 'victim'), `${data}/../victim`, 'relative/dir', data, `${data}//x`, `${data}/./x`]) {
      expect(() => prepare(s, { identity: good, writableDirs: [dir] }), dir).toThrow(/spawner: refusing/);
    }
    expect(fs.statSync(victim).mode & 0o7777).toBe(0o755);
  });

  it('accepts a directory below the data root', () => {
    const { data, s } = setup();
    if (process.getuid?.() !== 0) return; // owning a directory needs root; the refusals above are the point here
    expect(() => prepare(s, { identity: good, writableDirs: [path.join(data, 'plugins', 'x')] })).not.toThrow();
  });

  it('refuses a working directory outside the configured roots when a guest is started', () => {
    const { s } = setup();
    const spawn = (cwd: string) => (s as unknown as { spawn: (a: unknown) => unknown }).spawn({ id: 'plugin-x.1', identity: good, cwd, writableDirs: [], args: [], executable: '/bin/true' });
    expect(() => spawn('/etc')).toThrow(/refusing a working directory/);
    expect(() => spawn('/etc/../etc')).toThrow(/spawner: refusing/);
  });
});

describe('SpawnerTrust', () => {
  const trust = new SpawnerTrust(['/app/data/plugins'], ['/app']);
  it('takes a plain path below a root and nothing else', () => {
    expect(trust.writableDir('/app/data/plugins/cms')).toBe('/app/data/plugins/cms');
    expect(trust.writableDir('/app/data/plugins/cms/')).toBe('/app/data/plugins/cms');
    expect(() => trust.writableDir('/app/data/plugins')).toThrow();
    expect(() => trust.writableDir('/app/data/plugins-evil/x')).toThrow();
    expect(trust.cwd('/app/packages/frontend')).toBe('/app/packages/frontend');
    expect(trust.cwd('/app')).toBe('/app');
    expect(() => trust.writableDir('/app')).toThrow();
    expect(trust.cwd(undefined)).toBeUndefined();
  });
});
