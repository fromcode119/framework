import { Enum } from '@fromcode119/react-class-components/lang';

/**
 * Who makes the nightly copies of this server (Settings → Backups). There is no fourth answer: either
 * the platform makes them, a program on the server does, or nothing does — and the screen says which.
 */
export class NightlyBackupMode extends Enum {
  /** The platform copies its database and files every night, onto this server's disk. */
  static readonly PLATFORM = new NightlyBackupMode('platform');
  /** A program on the server (Borg, say) makes them; it reads the keep numbers from `data/backup-retention.json`. */
  static readonly SERVER = new NightlyBackupMode('server');
  /** Nothing makes them. */
  static readonly OFF = new NightlyBackupMode('off');

  private constructor(value: string) {
    super(value);
  }

  /** The member a stored setting names, or `null` when it names none. */
  static parse(value: unknown): NightlyBackupMode | null {
    if (value instanceof NightlyBackupMode) return value;
    return (NightlyBackupMode.fromValue(String(value ?? '').trim().toLowerCase()) as NightlyBackupMode | undefined) ?? null;
  }
}
