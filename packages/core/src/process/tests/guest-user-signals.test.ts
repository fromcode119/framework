import { afterEach, describe, expect, it, vi } from 'vitest';
import { GuestDiskMeasurement } from '@core/process/guest-disk-measurement';
import { GuestUserSignals } from '@core/process/guest-user-signals';

describe('a guest that does not hold still', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is stopped with the processes it starts while its list is read', () => {
    const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
    const scans = [[5], [5, 6], [6], [6, 7]];
    GuestUserSignals.send(20031, 'SIGKILL', [], () => scans.shift() ?? []);
    expect(kill.mock.calls.map(([pid]) => pid)).toEqual([5, 6, 7]);
  });

  it('is held only while what it moved is measured again', () => {
    const signals: string[] = [];
    const usage = (bytes: number, changed: boolean) => ({ bytes, files: 1, exhausted: false, changed });
    const measure = vi.fn().mockReturnValueOnce(usage(0, true)).mockReturnValueOnce(usage(900, false));
    expect(GuestDiskMeasurement.of(20032, ['/x'], measure, (_uid, signal) => signals.push(signal)).bytes).toBe(900);
    expect(signals).toEqual(['SIGSTOP', 'SIGCONT']);
    measure.mockReturnValueOnce(usage(5, false));
    GuestDiskMeasurement.of(20032, ['/x'], measure, (_uid, signal) => signals.push(signal));
    expect(signals).toHaveLength(2);
  });
});
