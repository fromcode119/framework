import { GuestResourceWatchdog } from '@core/process/guest-resource-watchdog';

/** Signals to everything that runs as a guest's own user. */
export class GuestUserSignals {
  /** Enough for any chain of processes a guest's task limit allows. */
  private static readonly SCANS = 200;

  /**
   * Sends `signal` (one that stops a process) to every process of `uid` but for the trees of `spare`. One that starts
   * another while the list is read is not in it, so the list is read until it twice holds nobody new: who has the
   * signal starts nothing any more. Never the app's user or root: a guest uid is only ever a guest.
   */
  static send(uid: number, signal: NodeJS.Signals, spare: number[] = [], pidsOf: (uid: number, spare: number[]) => number[] = GuestResourceWatchdog.pidsOf): void {
    if (!(uid > 0) || uid === process.getuid?.()) return;
    const reached = new Set<number>();
    for (let scan = 0, quiet = 0; scan < GuestUserSignals.SCANS && quiet < 2; scan += 1) {
      const found = pidsOf(uid, spare).filter((pid) => !reached.has(pid));
      quiet = found.length ? 0 : quiet + 1;
      for (const pid of found) {
        reached.add(pid);
        try { process.kill(pid, signal); } catch { /* already gone */ }
      }
    }
  }
}
