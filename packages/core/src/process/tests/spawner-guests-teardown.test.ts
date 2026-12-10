import { describe, expect, it, vi } from 'vitest';
import { ChildProcess } from 'child_process';
import { PrivilegedSpawner } from '@core/process/privileged-spawner';
import { SpawnerGuests } from '@core/process/spawner-guests';

/** Stopping a guest stops everything running as its user, not only the process the spawner started. */
describe('SpawnerGuests teardown', () => {
  const child = () => ({ pid: 10, exitCode: null, kill: vi.fn() }) as unknown as ChildProcess;

  it('stop kills the guest and every process of its user', () => {
    const killUser = vi.fn();
    const guests = new SpawnerGuests<string>(0, killUser);
    const c = child();
    guests.add('a.1', c, 'api', null, 20001);
    guests.stop('a.1');
    expect(c.kill).toHaveBeenCalledWith('SIGKILL');
    expect(killUser).toHaveBeenCalledWith(20001, []);
  });

  it('letting go of a guest nobody holds stops its whole user', () => {
    const killUser = vi.fn();
    const guests = new SpawnerGuests<string>(0, killUser);
    guests.add('a.1', child(), 'api', null, 20002);
    guests.release('api');
    expect(killUser).toHaveBeenCalledWith(20002, []);
  });

  it('the registry the extension host builds kills the whole user of a guest nobody holds any more', () => {
    const kill = vi.spyOn(PrivilegedSpawner, 'killUser').mockImplementation(() => undefined);
    const holder = {} as PrivilegedSpawner;
    const guests = PrivilegedSpawner.newGuests(0);
    guests.add('a.1', child(), holder, null, 20003);
    guests.release(holder);
    expect(kill).toHaveBeenCalledWith(20003, []);
    kill.mockRestore();
  });
});
