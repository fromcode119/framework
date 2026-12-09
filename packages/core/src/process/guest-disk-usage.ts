import fs from 'fs';
import path from 'path';

/**
 * What one guest keeps on disk: every file owned by its user, in its own directories and in the
 * places any user may write (`/tmp`, `/var/tmp`, `/run/lock`, `/dev/shm`). Each guest runs as a user of
 * its own, so the owner IS the plugin — a file it left in `/tmp` counts the same as one in its data dir.
 */
export class GuestDiskUsage {
  static get SHARED_DIRS(): string[] {
    return ['/tmp', '/var/tmp', '/run/lock', '/dev/shm'];
  }
  /** A plugin's own files past this count are a limit of their own: inodes run out before bytes do. */
  static readonly MAX_FILES = 100_000;
  /** Entries visited per measurement, whoever owns them — bounds the walk itself. */
  private static readonly MAX_VISITS = 1_000_000;
  /** Time the walk of shared places (only when they could not be closed) may take: other tenants' entries are free to list there. */
  static readonly SHARED_BUDGET_MS = 2_000;

  /**
   * Counts every file AND directory the user owns in `dirs` — its own directories and its own TMPDIR, nothing
   * shared. Every entry there is the guest's own, so both bounds are breaches: more than `maxVisits` entries
   * walked means `exhausted`, and the watchdog also stops it past MAX_FILES owned files.
   */
  static measure(uid: number, dirs: string[], sharedDirs: string[] = [], maxVisits = GuestDiskUsage.MAX_VISITS, budgetMs = GuestDiskUsage.SHARED_BUDGET_MS): { bytes: number; files: number; exhausted: boolean } {
    let bytes = 0;
    let files = 0;
    let visits = 0;
    const started = Date.now();
    const shared = new Set(sharedDirs);
    const pending = [...new Set([...dirs, ...sharedDirs])];
    while (pending.length) {
      const dir = pending.pop() as string;
      let names: string[];
      try {
        names = fs.readdirSync(dir);
      } catch {
        continue;
      }
      const inShared = shared.has(dir) || [...shared].some((root) => dir.startsWith(`${root}/`));
      for (const name of names) {
        // A shared place is full of other tenants' entries: only the user's own count toward the bound, and the walk
        // there has a time budget; running out of either is a breach (it cannot be shown the guest keeps nothing).
        if (!inShared) visits += 1;
        if (inShared && Date.now() - started > budgetMs) return { bytes, files, exhausted: true };
        if (visits > maxVisits || files > GuestDiskUsage.MAX_FILES) return { bytes, files, exhausted: true };
        const entry = path.join(dir, name);
        let stat: fs.Stats;
        try {
          stat = fs.lstatSync(entry);
        } catch {
          continue;
        }
        if (stat.isSymbolicLink()) continue;
        if (stat.uid === uid) {
          if (inShared) visits += 1;
          files += 1;
          if (!stat.isDirectory()) bytes += stat.size;
        }
        if (stat.isDirectory()) pending.push(entry);
      }
    }
    return { bytes, files, exhausted: false };
  }

  /**
   * Removes what `uid` left in the places any user may write. A plugin's data dir is its own and
   * outlives its process; `/tmp` is not, and what a stopped or removed plugin left there would otherwise
   * stay on the box's disk for good — and count against it again if it came back.
   */
  static removeShared(uid: number): number {
    let removed = 0;
    const pending = [...GuestDiskUsage.SHARED_DIRS];
    const owned: string[] = [];
    while (pending.length) {
      const dir = pending.pop() as string;
      let names: string[];
      try { names = fs.readdirSync(dir); } catch { continue; }
      for (const name of names) {
        const entry = path.join(dir, name);
        let stat: fs.Stats;
        try { stat = fs.lstatSync(entry); } catch { continue; }
        if (stat.uid === uid) owned.push(entry);
        else if (stat.isDirectory() && !stat.isSymbolicLink()) pending.push(entry);
      }
    }
    for (const entry of owned) {
      try { fs.rmSync(entry, { recursive: true, force: true }); removed += 1; } catch { /* already gone */ }
    }
    return removed;
  }
}
