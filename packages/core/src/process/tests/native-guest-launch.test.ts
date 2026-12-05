import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { ForkGuestLauncher } from '@core/process/fork-guest-launcher';
import { GuestProcessLauncher } from '@core/process/guest-process-launcher';
import { SpawnerGuestLauncher } from '@core/process/spawner-guest-launcher';
import type { SpawnerClient } from '@core/process/spawner-client';
import type { INativeGuestSpec } from '@core/process/interfaces/native-guest-spec.interface';
import type { ISpawnerPrepared } from '@core/process/interfaces/spawner-prepared.interface';

describe('native guests', () => {
  it('fills {socketDir} into every argument that names it', () => {
    const spec: INativeGuestSpec = { id: 'n', executable: '/bin/true', args: ['--listen', 'unix:{socketDir}/s.sock', 'plain'], cwd: '/', identity: null, writableDirs: [] };
    expect(GuestProcessLauncher.nativeArgsFor(spec, '/run/x')).toEqual(['--listen', 'unix:/run/x/s.sock', 'plain']);
  });

  it('starts a native program as our child with an empty environment and its socket directory', async () => {
    const guest = await new ForkGuestLauncher().launchNative({
      id: 'test-native-echo',
      executable: '/bin/sh',
      args: ['-c', 'echo "dir=$1"; env | grep -v -e __CF_USER_TEXT_ENCODING -e NODE_ENV -e "^PWD=" -e "^SHLVL=" -e "^_=" | wc -l | tr -d " "', 'sh', '{socketDir}'],
      cwd: process.cwd(),
      identity: { uid: 20000, gid: 20000 },
      writableDirs: [],
    });
    const lines: string[] = [];
    guest.onOutput((_stream, line) => lines.push(line));
    expect(fs.statSync(guest.socketDir).isDirectory()).toBe(true);
    const code = await new Promise<number | null>((resolve) => guest.onExit((exitCode) => resolve(exitCode)));
    expect(code).toBe(0);
    expect(lines).toEqual([`dir=${guest.socketDir}`, '0']);
    expect(guest.socketMode).toBe(0o600);
    expect(guest.launcher).toBeNull();
  });

  it('refuses to report a program that cannot start as started', async () => {
    await expect(new ForkGuestLauncher().launchNative({
      id: 'test-native-missing', executable: '/does/not/exist', args: [], cwd: process.cwd(), identity: null, writableDirs: [],
    })).rejects.toThrow('could not start');
  });

  it('asks the privileged spawner for the program, with its socket in the guest directory', async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'native-spawner-test-'));
    const prepared: ISpawnerPrepared = { hostDir: path.join(base, 'host'), guestDir: path.join(base, 'guest'), warnings: [] };
    const sent: INativeGuestSpec[] = [];
    const fake = {
      prepare: async () => prepared,
      forget: () => undefined,
      spawnNative: async (spec: INativeGuestSpec) => { sent.push(spec); return { pid: 4242 }; },
      kill: () => undefined,
      onExit: () => undefined,
      onOutput: () => undefined,
    } as unknown as SpawnerClient;
    const guest = await new SpawnerGuestLauncher(fake).launchNative({
      id: 'theme-abc', executable: '/opt/app/bin/renderer', args: ['serve', '--listen', 'unix:{socketDir}/r.sock'], cwd: '/', identity: { uid: 21001, gid: 21001 }, writableDirs: [],
    });
    expect(sent).toEqual([{ id: 'theme-abc', executable: '/opt/app/bin/renderer', args: ['serve', '--listen', `unix:${prepared.guestDir}/r.sock`], cwd: '/', identity: { uid: 21001, gid: 21001 }, writableDirs: [] }]);
    expect(guest.pid).toBe(4242);
    expect(guest.socketDir).toBe(prepared.guestDir);
    expect(guest.socketMode).toBe(0o666);
    fs.rmSync(base, { recursive: true, force: true });
  });
});
