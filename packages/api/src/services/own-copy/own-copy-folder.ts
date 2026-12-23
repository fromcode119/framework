import path from 'path';
import { BackupService, SystemConstants } from '@fromcode119/core';

/** Where the packages of one workspace are kept: with the backups, in a folder of its own. */
export class OwnCopyFolder {
  static of(workspaceId: string): string {
    return path.join(BackupService.getBackupsDirectory(SystemConstants.BACKUPS.OWN_COPIES_SUBDIR), path.basename(workspaceId));
  }

  /** One package in it. A name that is no plain file name is refused: nothing outside the folder is reached. */
  static file(workspaceId: string, name: string): string {
    if (!name || name !== path.basename(name) || name.startsWith('.')) throw new Error('Not the name of a package.');
    return path.join(OwnCopyFolder.of(workspaceId), name);
  }
}
