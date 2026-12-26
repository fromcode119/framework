import * as os from 'os';

/**
 * Work the platform does for itself (building an extension, installing its packages) beside the visitors it serves.
 *
 * It runs on the same machine as the sites, and at the api's own priority it took one and a half processors while
 * pages waited seconds. At the lowest priority it takes only what the api leaves; what it starts inherits that.
 */
export class BackgroundPriority {
  /** Lowers a process just started. One that has already ended, or a system that refuses, is left as it is. */
  static give(child: { pid?: number } | undefined): void {
    if (!child?.pid) return;
    try {
      os.setPriority(child.pid, os.constants.priority.PRIORITY_LOW);
    } catch {
      // Ended already, or not allowed: the work goes on at the priority it has.
    }
  }

  /** The same for a process started through a promise that carries it (`promisify(execFile)`). */
  static of<T extends PromiseLike<unknown> & { child?: { pid?: number } }>(running: T): T {
    BackgroundPriority.give(running.child);
    return running;
  }
}
