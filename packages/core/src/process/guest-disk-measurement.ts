import { GuestDiskUsage } from '@core/process/guest-disk-usage';
import { GuestUserSignals } from '@core/process/guest-user-signals';

/**
 * What a running guest keeps on disk. What it moves while its directories are read may be in none of them, so where a
 * directory changed meanwhile the guest is held still for the moment it takes to read them again. A guest that cannot
 * be held cannot be measured, which counts as `exhausted`.
 */
export class GuestDiskMeasurement {
  static of(
    uid: number,
    dirs: string[],
    measure: typeof GuestDiskUsage.measure = GuestDiskUsage.measure,
    signals: Pick<typeof GuestUserSignals, 'hold' | 'moving' | 'resume'> = GuestUserSignals,
  ): ReturnType<typeof GuestDiskUsage.measure> {
    const moving = measure(uid, dirs);
    if (!moving.changed || moving.exhausted) return moving;
    try {
      const held = signals.hold(uid);
      const still = measure(uid, dirs);
      // Held at first and moving now: something woke it while it was measured.
      return held && signals.moving(uid).length === 0 ? still : { ...still, exhausted: true };
    } finally {
      signals.resume(uid);
    }
  }
}
