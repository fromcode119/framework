import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChildProcess } from 'child_process';
import { PrivilegedSpawner } from '@core/process/privileged-spawner';
import { GuestResourceWatchdog } from '@core/process/guest-resource-watchdog';

/**
 * A plugin's old and new process run as the SAME user while an update swaps them. Stopping the old one
 * stopped the whole user, the new process with it: after a live update (2026-12-10) the shop plugin had
 * no process at all, and every one of its routes answered 503 until the containers were restarted.
 */
describe('stopping one of two guests of the same user', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  /** 89 is replaced by 305; each started a worker of its own, and 600 is one whose parent already died. */
  const parents: Record<number, number> = { 89: 7, 305: 7, 90: 89, 306: 305, 307: 306, 600: 1 };

  const setUp = () => {
    const killed: number[] = [];
    const alive = new Set([89, 90, 305, 306, 307, 600]);
    vi.spyOn(GuestResourceWatchdog, 'pidsOf').mockImplementation(() => [...alive]);
    vi.spyOn(GuestResourceWatchdog, 'parentOf').mockImplementation((pid) => parents[pid] ?? 0);
    vi.spyOn(process, 'kill').mockImplementation((pid) => { killed.push(Number(pid)); alive.delete(Number(pid)); return true; });
    const child = (pid: number) => ({ pid, exitCode: null, signalCode: null, kill: () => { killed.push(pid); alive.delete(pid); return true; } }) as unknown as ChildProcess;
    const guests = PrivilegedSpawner.newGuests(0);
    guests.add('plugin-shop.h.1', child(89), {} as PrivilegedSpawner, null, 20004);
    guests.add('plugin-shop.h.2', child(305), {} as PrivilegedSpawner, null, 20004);
    return { guests, killed };
  };

  it('leaves the replacement and its own processes running', () => {
    const { guests, killed } = setUp();

    guests.stop('plugin-shop.h.1');

    expect(killed.sort((a, b) => a - b)).toEqual([89, 90, 600]);
  });

  it('stops everything left of the user once the last guest of it is stopped', () => {
    const { guests, killed } = setUp();

    guests.stop('plugin-shop.h.1');
    guests.stop('plugin-shop.h.2');

    expect(killed.sort((a, b) => a - b)).toEqual([89, 90, 305, 306, 307, 600]);
  });
});
