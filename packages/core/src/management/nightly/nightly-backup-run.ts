import fs from 'fs';
import { BackupKeepMetaKeys } from '@core/constants/backup-keep-meta-keys.constants';
import { BackupKeepValues } from '@core/management/backup-keep-values';
import { NightlyBackupMode } from '@core/management/nightly/enums/nightly-backup-mode.enum';
import { NightlyBackupRetention } from '@core/management/nightly/nightly-backup-retention';
import { NightlyBackupSnapshot } from '@core/management/nightly/nightly-backup-snapshot';
import { NightlyBackupStore } from '@core/management/nightly/nightly-backup-store';

/**
 * The nightly copy, run by the api's scheduler every few minutes: it makes the day's copy once the
 * configured time has passed and the day has none, then deletes the copies the keep numbers no longer
 * hold. Run often rather than once at the hour, so a server that was down at that hour still makes the
 * day's copy when it is back, and a changed hour applies without a restart.
 *
 * Everything it does is decided by the settings on Settings → Backups and nothing else: with the mode
 * not `platform`, an unreadable hour or keep numbers that are not all whole numbers, it makes no copy and
 * deletes nothing.
 */
export class NightlyBackupRun {
  /** After a failed run, how long before the day's copy is tried again. */
  static readonly RETRY_AFTER_MS = 60 * 60 * 1000;
  /** A partial copy older than this belongs to a run that died, not to one still writing. */
  static readonly ABANDONED_AFTER_MS = 6 * 60 * 60 * 1000;
  private static running = false;

  constructor(
    private readonly read: (key: string) => Promise<string | null>,
    private readonly store: NightlyBackupStore = new NightlyBackupStore(),
  ) {}

  /** `HH:MM` as minutes after midnight, or `null` when the setting is not a time. */
  static minutes(value: string | null): number | null {
    const match = String(value ?? '').trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  }

  /** The server's local calendar day of `now`, `YYYY-MM-DD`: a copy is named for the day it was made. */
  static day(now: Date): string {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  /** Makes the day's copy when it is due. Answers whether it made one. */
  async runIfDue(now: Date = new Date()): Promise<boolean> {
    const keys = BackupKeepMetaKeys.ALL;
    if (NightlyBackupMode.parse(await this.read(keys.BACKUP_NIGHTLY_MODE)) !== NightlyBackupMode.PLATFORM) return false;
    const at = NightlyBackupRun.minutes(await this.read(keys.BACKUP_NIGHTLY_AT));
    const values = new Map<string, string | undefined>();
    for (const key of [keys.BACKUP_KEEP_DAILY, keys.BACKUP_KEEP_WEEKLY, keys.BACKUP_KEEP_MONTHLY]) values.set(key, (await this.read(key)) ?? undefined);
    const keep = BackupKeepValues.fromSettings((key) => values.get(key));
    if (at === null || !keep) return false;
    if (now.getHours() * 60 + now.getMinutes() < at) return false;

    const date = NightlyBackupRun.day(now);
    if (this.store.read(date) || NightlyBackupRun.running || this.anotherRunWriting(now)) return false;
    const status = this.store.readStatus();
    if (status?.lastError && status.lastAttemptAt && now.getTime() - Date.parse(status.lastAttemptAt) < NightlyBackupRun.RETRY_AFTER_MS) return false;
    return this.make(date, keep, now);
  }

  private async make(date: string, keep: BackupKeepValues, now: Date): Promise<boolean> {
    NightlyBackupRun.running = true;
    try {
      const snapshot = await NightlyBackupSnapshot.create(this.store, date);
      await this.prune(keep);
      this.store.writeStatus({ lastAttemptAt: now.toISOString(), lastSuccessAt: new Date().toISOString(), lastSnapshot: date, lastError: null, lastWarnings: snapshot.manifest.warnings });
      return true;
    } catch (error) {
      const previous = this.store.readStatus();
      this.store.writeStatus({
        lastAttemptAt: now.toISOString(),
        lastSuccessAt: previous?.lastSuccessAt ?? null,
        lastSnapshot: previous?.lastSnapshot ?? null,
        lastError: String((error as Error)?.message || error),
        lastWarnings: previous?.lastWarnings ?? [],
      });
      return false;
    } finally {
      NightlyBackupRun.running = false;
    }
  }

  /** Deletes the copies the keep numbers no longer hold. */
  async prune(keep: BackupKeepValues): Promise<string[]> {
    const snapshots = this.store.list();
    const kept = NightlyBackupRetention.keep(snapshots.map((snapshot) => snapshot.name), keep);
    const removed = snapshots.filter((snapshot) => !kept.has(snapshot.name)).map((snapshot) => snapshot.name);
    for (const name of removed) await this.store.remove(name);
    return removed;
  }

  /** True while another api's partial copy is fresh; a stale one is removed. */
  private anotherRunWriting(now: Date): boolean {
    let writing = false;
    for (const partial of this.store.partials()) {
      const age = now.getTime() - fs.statSync(partial).mtimeMs;
      if (age < NightlyBackupRun.ABANDONED_AFTER_MS) writing = true;
      else fs.rmSync(partial, { recursive: true, force: true });
    }
    return writing;
  }
}
