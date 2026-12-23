import path from 'path';
import { BackupService, SystemConstants } from '@fromcode119/core';

/** Where the packages of one workspace are kept: with the backups, in a folder of its own. */
export class OwnCopyFolder {
  static of(workspaceId: string): string {
    return path.join(BackupService.getBackupsDirectory(SystemConstants.BACKUPS.OWN_COPIES_SUBDIR), path.basename(workspaceId));
  }
}
