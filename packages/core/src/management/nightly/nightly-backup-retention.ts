import { BackupKeepValues } from '@core/management/backup-keep-values';

/**
 * Which nightly copies stay, by the same rule Borg's `prune` uses, so the three numbers on the backups
 * screen mean one thing whichever of the two makes the copies:
 *
 * - `daily`: the newest copy of each of the newest N days that have one;
 * - `weekly`: then the newest copy of each of the newest N ISO weeks, not counting a copy the daily
 *   rule already kept;
 * - `monthly`: the same per calendar month, after both.
 *
 * When a rule finds fewer periods than it may keep, it also keeps the oldest copy there is, so the
 * first weeks of a new server do not delete the only old copy it has.
 */
export class NightlyBackupRetention {
  /** The copies to keep, of `dates` (`YYYY-MM-DD`, any order). */
  static keep(dates: string[], numbers: BackupKeepValues): Set<string> {
    const newestFirst = [...new Set(dates)].sort().reverse();
    const kept = new Set<string>();
    NightlyBackupRetention.rule(newestFirst, numbers.daily, (date) => date, kept);
    NightlyBackupRetention.rule(newestFirst, numbers.weekly, NightlyBackupRetention.isoWeek, kept);
    NightlyBackupRetention.rule(newestFirst, numbers.monthly, (date) => date.slice(0, 7), kept);
    return kept;
  }

  private static rule(newestFirst: string[], count: number, period: (date: string) => string, kept: Set<string>): void {
    if (count <= 0 || !newestFirst.length) return;
    let last = '';
    let taken = 0;
    for (const date of newestFirst) {
      const current = period(date);
      if (current === last) continue;
      last = current;
      if (kept.has(date)) continue;
      kept.add(date);
      taken += 1;
      if (taken === count) return;
    }
    kept.add(newestFirst[newestFirst.length - 1]);
  }

  /** `YYYY-Www` of a `YYYY-MM-DD` date: the week starts on Monday and belongs to the year of its Thursday. */
  static isoWeek(date: string): string {
    const day = new Date(`${date}T00:00:00Z`);
    const weekday = (day.getUTCDay() + 6) % 7;
    const thursday = new Date(day.getTime() + (3 - weekday) * 86400000);
    const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
    const week = 1 + Math.floor((thursday.getTime() - yearStart) / (7 * 86400000));
    return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
  }
}
