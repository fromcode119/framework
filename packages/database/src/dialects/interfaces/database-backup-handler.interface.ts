import { IDatabaseBackupContext } from '@database/dialects/interfaces/database-backup-context.interface';

export interface IDatabaseBackupHandler {
  readonly dialect: string;

  createBackup(dbUrl: string, context: IDatabaseBackupContext): Promise<string | null>;

  /**
   * Replaces the database's contents with a dump `createBackup` wrote. Throws, naming the reason, when it
   * could not; where the dialect allows it the restore is one transaction, so a failure changes nothing.
   */
  restoreBackup(dbUrl: string, dumpPath: string, projectRoot: string): Promise<void>;
}
