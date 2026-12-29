import os from 'os';
import { GuestProcessThreads } from '@core/process/guest-process-threads';
import { GuestResourceWatchdog } from '@core/process/guest-resource-watchdog';

/**
 * Signals to everything that runs as a guest's own user. A process that starts another while the list of them is read
 * is not the only one in it, so the list is read again until it twice holds nobody left to signal.
 * Never the app's user or root: a guest uid is only ever a guest.
 */
export class GuestUserSignals {
  /** Enough for any chain of processes a guest's task limit allows. */
  private static readonly SCANS = 200;

  /** Kills every process of `uid` but for the trees of `spare`. */
  static kill(uid: number, spare: number[] = [], pidsOf: (uid: number, spare: number[]) => number[] = GuestResourceWatchdog.pidsOf): void {
    const reached = new Set<number>();
    GuestUserSignals.untilNobody(uid, 'SIGKILL', () => {
      const found = pidsOf(uid, spare).filter((pid) => !reached.has(pid));
      for (const pid of found) reached.add(pid);
      return found;
    });
  }

  /**
   * Holds every process of `uid` still; false when they would not hold. One that still ran may have woken another that
   * was held already, so what counts is how each is found, not who was sent the signal.
   */
  static hold(uid: number, moving: (uid: number) => number[] = GuestUserSignals.moving): boolean {
    return GuestUserSignals.untilNobody(uid, 'SIGSTOP', () => moving(uid));
  }

  /** The processes of `uid` that are not held. */
  private static moving(uid: number): number[] {
    return GuestResourceWatchdog.pidsOf(uid).filter((pid) => !GuestUserSignals.isHeld(pid));
  }

  /** Lets a held guest go on. Once over the list: nobody held has started anything, and who goes on may start many. */
  static resume(uid: number, pidsOf: (uid: number) => number[] = GuestResourceWatchdog.pidsOf): void {
    if (GuestUserSignals.isGuest(uid)) GuestUserSignals.send(pidsOf(uid), 'SIGCONT');
  }

  private static untilNobody(uid: number, signal: NodeJS.Signals, left: () => number[]): boolean {
    if (!GuestUserSignals.isGuest(uid)) return false;
    for (let scan = 0, quiet = 0; scan < GuestUserSignals.SCANS; scan += 1) {
      const found = left();
      quiet = found.length ? 0 : quiet + 1;
      if (quiet === 2) return true;
      GuestUserSignals.send(found, signal);
    }
    return false;
  }

  private static send(pids: number[], signal: NodeJS.Signals): void {
    for (const pid of pids) {
      try { process.kill(pid, signal); } catch { /* already gone */ }
    }
  }

  private static isGuest(uid: number): boolean {
    return uid > 0 && uid !== process.getuid?.();
  }

  /**
   * With the stop waiting for it, or every one of its threads stopped or ended. A stop that waits is enough: a process
   * inside the kernel (starting another, say, which may be held itself) takes it before it runs anything of its own.
   */
  private static isHeld(pid: number): boolean {
    const threads = GuestProcessThreads.statusesOf(pid);
    return threads.every((status) => /^State:\s+[TZX]/m.test(status)) || threads.some(GuestUserSignals.stopWaits);
  }

  private static stopWaits(status: string): boolean {
    const waiting = BigInt(`0x${/^ShdPnd:\s+([0-9a-f]+)/m.exec(status)?.[1] ?? '0'}`);
    return ((waiting >> BigInt(os.constants.signals.SIGSTOP - 1)) & 1n) === 1n;
  }
}
