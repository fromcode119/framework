import { afterEach, describe, expect, it, vi } from 'vitest';
import { GuestDiskMeasurement } from '@core/process/guest-disk-measurement';
import { GuestUserSignals } from '@core/process/guest-user-signals';

describe('a guest that does not hold still', () => {
  afterEach(() => vi.restoreAllMocks());
  const usage = (bytes: number, changed: boolean) => ({ bytes, files: 1, exhausted: false, changed });

  it('is stopped with the processes it starts while its list is read', () => {
    const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
    const scans = [[5], [5, 6], [6], [6, 7]];
    GuestUserSignals.kill(20031, [], () => scans.shift() ?? []);
    expect(kill.mock.calls.map(([pid]) => pid)).toEqual([5, 6, 7]);
  });

  it('is held only once every process is found held, one woken again included', () => {
    const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
    const moving = [[5, 6], [6], [], [5]];
    expect(GuestUserSignals.hold(20033, () => moving.shift() ?? [])).toBe(true);
    expect(kill.mock.calls.map(([pid]) => pid)).toEqual([5, 6, 6, 5]);
    expect(GuestUserSignals.hold(20033, () => [5])).toBe(false);
  });

  it('is measured again while held, and goes on', () => {
    const signals = { hold: vi.fn(() => true), moving: () => [], resume: vi.fn() };
    const measure = vi.fn().mockReturnValueOnce(usage(0, true)).mockReturnValueOnce(usage(900, true));
    expect(GuestDiskMeasurement.of(20032, ['/x'], measure, signals)).toMatchObject({ bytes: 900, exhausted: false });
    expect(signals.resume).toHaveBeenCalledTimes(1);
    GuestDiskMeasurement.of(20032, ['/x'], measure.mockReturnValueOnce(usage(5, false)), signals);
    expect(signals.hold).toHaveBeenCalledTimes(1);
  });

  it('that cannot be held, or was woken while it was measured, is over its limit', () => {
    const resume = vi.fn();
    const measured = (hold: boolean, woken: number[]) => GuestDiskMeasurement.of(20034, ['/x'], () => usage(1, true), { hold: () => hold, moving: () => woken, resume });
    expect(measured(false, []).exhausted).toBe(true);
    expect(measured(true, [5]).exhausted).toBe(true);
    expect(measured(true, []).exhausted).toBe(false);
    expect(resume).toHaveBeenCalledTimes(3);
  });
});
