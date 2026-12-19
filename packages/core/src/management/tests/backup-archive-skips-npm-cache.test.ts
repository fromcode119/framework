import { describe, expect, it } from 'vitest';
import { BackupArchivePathService } from '@core/management/helpers/backup-archive-path-service';

describe('BackupArchivePathService package manager caches', () => {
  it('leaves a plugin\'s .npm-cache out of the archive and keeps its code', () => {
    expect(BackupArchivePathService.isArchivePathExcluded('plugins/example/.npm-cache/_cacache/index-v5/ab')).toBe(true);
    expect(BackupArchivePathService.isArchivePathExcluded('plugins/example/index.js')).toBe(false);
  });
});
