import { IDatabaseManager } from '@database/interfaces/database-manager.interface';
import { IDatabaseBackupHandler } from '@database/dialects/interfaces/database-backup-handler.interface';
import { IDatabaseDialectResolver } from '@database/dialects/interfaces/database-dialect-resolver.interface';

export interface IDatabaseDialectDefinition {
  readonly dialect: string;
  readonly protocols: readonly string[];

  createManager(connection: string): IDatabaseManager;

  createResolver(): IDatabaseDialectResolver;

  createBackupHandler(): IDatabaseBackupHandler | null;
}