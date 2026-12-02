import fs from 'fs';
import path from 'path';
import { ProjectPaths } from '@core/config/paths';
import { BackupKeepReceipt } from '@core/management/backup-keep-receipt';
import { BackupKeepValues } from '@core/management/backup-keep-values';

/**
 * The two small files that connect the backup settings to the job that makes the backups.
 *
 * The job is a program on the server, not part of this process, and it cannot ask the database. So the
 * numbers an operator set in Settings → Backups are written to `data/backup-retention.json`, and the job
 * answers with `data/backup-retention-read.json` after each run. The screen shows that answer, so a
 * number that nothing reads says so instead of looking like it is in force.
 *
 * Both live in the data folder, which is part of what the job backs up and restores.
 */
export class BackupKeepFile {
  static readonly REQUEST_FILE = 'backup-retention.json';
  static readonly RECEIPT_FILE = 'backup-retention-read.json';

  constructor(private readonly directory: string = ProjectPaths.getDataDir()) {}

  get requestPath(): string {
    return path.join(this.directory, BackupKeepFile.REQUEST_FILE);
  }

  get receiptPath(): string {
    return path.join(this.directory, BackupKeepFile.RECEIPT_FILE);
  }

  /** The numbers currently written for the job, or `null` when there is no readable file. */
  readRequest(): BackupKeepValues | null {
    return BackupKeepValues.fromJson(this.readJson(this.requestPath));
  }

  /**
   * Brings the file in line with the stored settings. Nothing is written while the settings are not all
   * valid numbers, and a failure to write is returned, not thrown: a full disk must not stop the api.
   */
  static syncFromSettings(read: (key: string) => string | undefined, directory?: string): { written: boolean; error?: string } {
    const values = BackupKeepValues.fromSettings(read);
    if (!values) return { written: false };
    try {
      return { written: new BackupKeepFile(directory).write(values) };
    } catch (error) {
      return { written: false, error: String((error as Error)?.message || error) };
    }
  }

  /** Writes the numbers for the job. Rewrites nothing when the file already says the same. */
  write(values: BackupKeepValues, now: Date = new Date()): boolean {
    const current = this.readRequest();
    if (current && current.sameAs(values)) return false;
    fs.mkdirSync(this.directory, { recursive: true });
    const body = JSON.stringify({ keepDaily: values.daily, keepWeekly: values.weekly, keepMonthly: values.monthly, writtenAt: now.toISOString() }, null, 2);
    const temporary = `${this.requestPath}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${body}\n`, { mode: 0o644 });
    fs.renameSync(temporary, this.requestPath);
    return true;
  }

  /** What the job last reported, or `null` while it never has. */
  readReceipt(): BackupKeepReceipt | null {
    if (!fs.existsSync(this.receiptPath)) return null;
    return BackupKeepReceipt.parse(fs.readFileSync(this.receiptPath, 'utf8'));
  }

  private readJson(file: string): Record<string, unknown> | null {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  }
}
