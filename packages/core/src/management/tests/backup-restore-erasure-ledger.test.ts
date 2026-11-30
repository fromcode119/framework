import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as tar from 'tar';
import { ProjectPaths } from '@core/config/paths';
import { BackupService } from '@core/management/backup-service';
import { BackupArchivePathService } from '@core/management/helpers/backup-archive-path-service';
import { ErasureLedger } from '@core/plugin/services/people/replay/erasure-ledger';

describe('restoring a backup over the erasure ledger', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'restore-ledger-'));
  afterEach(() => { vi.restoreAllMocks(); fs.rmSync(root, { recursive: true, force: true }); });

  const record = (id: string, erasedAt: string) => ({
    id, erasedAt, tenantId: null, userId: '1', accountCreatedAt: null, persons: [], strategies: {}, signInLocked: false,
  });

  it('keeps the erasures made since the backup was taken', async () => {
    const data = path.join(root, 'data');
    vi.spyOn(ProjectPaths, 'getDataDir').mockReturnValue(data);
    vi.spyOn(BackupArchivePathService, 'resolveRestoreDirectory').mockResolvedValue(root);
    const ledger = new ErasureLedger();
    ledger.append(record('before', '2026-01-01T00:00:00.000Z'));
    const archive = path.join(root, 'backup.tar.gz');
    await tar.create({ gzip: true, file: archive, cwd: root }, ['data']);
    ledger.append(record('after', '2026-02-01T00:00:00.000Z'));

    await BackupService.restore(archive, root);

    expect(ledger.read().map((entry) => entry.id)).toEqual(['before', 'after']);
  });
});
