import fs from 'fs';

/** What the kernel stops first when the container is out of memory. */
export class GuestStopOrder {
  /** Added to a guest's score, out of 1000, when the kernel chooses what to stop. */
  private static readonly SCORE = 500;

  /**
   * Left to itself the kernel stops the largest process it finds; told so, it takes a guest, which is started again,
   * and not the app everybody's pages come from. Where the system refuses, its own choice stays.
   */
  static beforeTheApp(pid: number): void {
    try { fs.writeFileSync(`/proc/${pid}/oom_score_adj`, String(GuestStopOrder.SCORE)); } catch { /* not Linux, or already gone */ }
  }
}
