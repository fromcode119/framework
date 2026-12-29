import { GuestDiskUsage } from '@core/process/guest-disk-usage';
import { GuestUserSignals } from '@core/process/guest-user-signals';

/**
 * What a running guest keeps on disk. What it moves while its directories are read is in none of them, so where
 * something was gone when it was looked at, the guest is held still for the moment it takes to read them again.
 */
export class GuestDiskMeasurement {
  static of(
    uid: number,
    dirs: string[],
    measure: typeof GuestDiskUsage.measure = GuestDiskUsage.measure,
    signal: (uid: number, signal: NodeJS.Signals) => void = GuestUserSignals.send,
  ): ReturnType<typeof GuestDiskUsage.measure> {
    const moving = measure(uid, dirs);
    if (!moving.changed || moving.exhausted) return moving;
    signal(uid, 'SIGSTOP');
    try {
      return measure(uid, dirs);
    } finally {
      signal(uid, 'SIGCONT');
    }
  }
}
