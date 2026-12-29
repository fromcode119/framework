import { GuestDiskUsage } from '@core/process/guest-disk-usage';
import { GuestUserSignals } from '@core/process/guest-user-signals';

/**
 * What a running guest keeps on disk. What it moves while its directories are read may be in none of them, so where a
 * directory changed meanwhile the guest is held still and they are read again. Only a reading nothing changed during
 * counts: a guest that does not hold still for one in `TRIES` cannot be measured, which counts as `exhausted`.
 */
export class GuestDiskMeasurement {
  /** What a held guest was in the middle of (one call to the kernel) may still end during the first. */
  private static readonly TRIES = 3;
  /** Longer than a step of the kernel's clock for file times, so a change from now on shows a later time. */
  private static readonly SETTLE_MS = 12;

  static of(
    uid: number,
    dirs: string[],
    measure: typeof GuestDiskUsage.measure = GuestDiskUsage.measure,
    signals: Pick<typeof GuestUserSignals, 'hold' | 'resume'> = GuestUserSignals,
  ): ReturnType<typeof GuestDiskUsage.measure> {
    let usage = measure(uid, dirs);
    if (!usage.changed || usage.exhausted) return usage;
    try {
      for (let tried = 0; tried < GuestDiskMeasurement.TRIES; tried += 1) {
        const held = signals.hold(uid);
        const since = Date.now() + 1;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, GuestDiskMeasurement.SETTLE_MS);
        usage = measure(uid, dirs, undefined, since);
        if (held && !usage.changed) return usage;
      }
      return { ...usage, exhausted: true };
    } finally {
      signals.resume(uid);
    }
  }
}
