import { BackupKeepMetaKeys } from '@core/constants/backup-keep-meta-keys.constants';

/**
 * How many daily, weekly and monthly copies of the server backup are kept: the three settings together.
 *
 * Built from stored settings and from nothing else. A setting that is missing or not a whole number
 * makes the whole set unusable — there is no number to fall back to in code, because a made-up
 * retention would be handed to a job that deletes backups.
 */
export class BackupKeepValues {
  constructor(
    readonly daily: number,
    readonly weekly: number,
    readonly monthly: number,
  ) {}

  /** The stored values, or `null` while any of the three is not a whole number of at least 0. */
  static fromSettings(read: (key: string) => string | undefined): BackupKeepValues | null {
    const keys = BackupKeepMetaKeys.ALL;
    const numbers = [keys.BACKUP_KEEP_DAILY, keys.BACKUP_KEEP_WEEKLY, keys.BACKUP_KEEP_MONTHLY].map((key) => {
      const text = String(read(key) ?? '').trim();
      return /^\d+$/.test(text) ? Number(text) : NaN;
    });
    return numbers.every((value) => Number.isSafeInteger(value)) ? new BackupKeepValues(numbers[0], numbers[1], numbers[2]) : null;
  }

  /** The three numbers of a `backup-retention.json` object, or `null` when it does not hold them. */
  static fromJson(value: Record<string, unknown> | null | undefined): BackupKeepValues | null {
    const names: Record<string, unknown> = {
      [BackupKeepMetaKeys.ALL.BACKUP_KEEP_DAILY]: value?.keepDaily,
      [BackupKeepMetaKeys.ALL.BACKUP_KEEP_WEEKLY]: value?.keepWeekly,
      [BackupKeepMetaKeys.ALL.BACKUP_KEEP_MONTHLY]: value?.keepMonthly,
    };
    return BackupKeepValues.fromSettings((key) => (names[key] === undefined || names[key] === null ? undefined : String(names[key])));
  }

  static isKey(key: string): boolean {
    return (Object.values(BackupKeepMetaKeys.ALL) as string[]).includes(key);
  }

  sameAs(other: BackupKeepValues): boolean {
    return this.daily === other.daily && this.weekly === other.weekly && this.monthly === other.monthly;
  }
}
