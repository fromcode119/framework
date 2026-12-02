import type { IBackupCatalogGroup } from '@fromcode119/core';
import type { ISystemBackupCapabilities } from '@api/services/interfaces/system-backup-capabilities.interface';

export interface ISystemBackupListResponse {
  groups: IBackupCatalogGroup[];
  capabilities: ISystemBackupCapabilities;
  /** What the server's backup job last reported applying; `null` while it never has. */
  keepReceipt: { readAt: string; daily: number; weekly: number; monthly: number } | null;
}
