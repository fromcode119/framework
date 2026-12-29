import { describe, expect, it, vi } from 'vitest';
import { ChildProcess } from 'child_process';
import { GuestResourceWatchdog } from '@core/process/guest-resource-watchdog';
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

  it('stopping a replaced guest spares the one that took its place under the same user', () => {
    const killUser = vi.fn();
    const guests = new SpawnerGuests<string>(0, killUser);
    guests.add('a.1', { pid: 11, exitCode: null, kill: vi.fn() } as unknown as ChildProcess, 'api', null, 20004);
    guests.add('a.2', { pid: 12, exitCode: null, kill: vi.fn() } as unknown as ChildProcess, 'api', null, 20004);
    guests.stop('a.1');
    expect(killUser).toHaveBeenCalledWith(20004, [12]);
  });

  it('what an ended guest left running is stopped, but not another guest of the same user', () => {
    const killUser = vi.fn();
    const guests = new SpawnerGuests<string>(0, killUser);
    const ended = { pid: 11, exitCode: 0, kill: vi.fn() } as unknown as ChildProcess;
    guests.add('a.1', ended, 'api', null, 20005);
    guests.add('a.2', { pid: 12, exitCode: null, kill: vi.fn() } as unknown as ChildProcess, 'api', null, 20005);
    guests.stopLeftBy(ended, 20005);
    expect(killUser).toHaveBeenCalledWith(20005, [12]);
  });

  it('spares the whole tree of a spared guest and nothing else', () => {
    const parents: Record<number, number> = { 12: 5, 30: 12, 31: 30, 40: 1 };
    const parentOf = (pid: number) => parents[pid] ?? 0;
    expect([12, 30, 31, 40].filter((pid) => !GuestResourceWatchdog.descendsFrom(pid, [12], parentOf))).toEqual([40]);
  });
});
