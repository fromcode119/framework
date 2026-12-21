import { describe, expect, it } from 'vitest';
import { BackupKeepValues } from '@core/management/backup-keep-values';
import { NightlyBackupRetention } from '@core/management/nightly/nightly-backup-retention';

/** Every day from `from` for `days` days, `YYYY-MM-DD`. */
function days(from: string, count: number): string[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) => new Date(start + index * 86400000).toISOString().slice(0, 10));
}

describe('NightlyBackupRetention', () => {
  it('keeps the newest daily copies, then one per earlier week and one per earlier month, as Borg prune does', () => {
    const kept = [...NightlyBackupRetention.keep(days('2026-08-01', 143), new BackupKeepValues(14, 8, 3))].sort();
    // 143 nightly copies, 1 Aug - 21 Dec 2026: the 14 newest days, then the newest copy of each of the
    // 8 weeks before them (Sundays), then the newest of each of the 3 months before those.
    expect(kept.filter((date) => date >= '2026-12-08')).toHaveLength(14);
    expect(kept.filter((date) => date < '2026-12-08')).toEqual([
      '2026-09-30', '2026-10-18', '2026-10-25', '2026-10-31', '2026-11-01', '2026-11-08',
      '2026-11-15', '2026-11-22', '2026-11-29', '2026-11-30', '2026-12-06',
    ]);
    expect(kept).toHaveLength(14 + 8 + 3);
  });

  it('keeps the oldest copy while a rule has fewer periods than it may keep', () => {
    const kept = NightlyBackupRetention.keep(['2026-12-19', '2026-12-20', '2026-12-21'], new BackupKeepValues(1, 8, 0));
    // 21st: daily. 20th: the newest of the week before. 19th: the oldest, as weekly found one week of eight.
    expect([...kept].sort()).toEqual(['2026-12-19', '2026-12-20', '2026-12-21']);
  });

  it('keeps only what the numbers say, newest first', () => {
    expect([...NightlyBackupRetention.keep(days('2026-12-01', 10), new BackupKeepValues(2, 0, 0))].sort()).toEqual(['2026-12-09', '2026-12-10']);
  });

  it('numbers ISO weeks from Monday, in the year of their Thursday', () => {
    expect(NightlyBackupRetention.isoWeek('2026-12-21')).toBe('2026-W52');
    expect(NightlyBackupRetention.isoWeek('2026-12-20')).toBe('2026-W51');
    expect(NightlyBackupRetention.isoWeek('2027-01-01')).toBe('2026-W53');
    expect(NightlyBackupRetention.isoWeek('2021-01-03')).toBe('2020-W53');
  });
});
