import { BackupSectionKey } from '@fromcode119/core';
import { IBackupCatalogGroupView } from '@/components/settings/backups/interfaces/backup-catalog-group-view.interface';
import { IBackupKeepReceiptView } from '@/components/settings/backups/interfaces/backup-keep-receipt-view.interface';
import { INightlyBackupStatusView } from '@/components/settings/backups/interfaces/nightly-backup-status-view.interface';
import { ISystemBackupCapabilities } from '@/components/settings/backups/interfaces/system-backup-capabilities.interface';
import { ISystemBackupListResponseView } from '@/components/settings/backups/interfaces/system-backup-list-response-view.interface';
import { ISystemBackupMutationResponseView } from '@/components/settings/backups/interfaces/system-backup-mutation-response-view.interface';
import { IBackupProgressView } from '@/components/settings/backups/interfaces/backup-progress-view.interface';
import { IBackupDownloadProgressView } from '@/components/settings/backups/interfaces/backup-download-progress-view.interface';
import { IRestorePreviewResponseView } from '@/components/settings/backups/interfaces/restore-preview-response-view.interface';
import { IRestoreExecuteResponseView } from '@/components/settings/backups/interfaces/restore-execute-response-view.interface';

export interface ISystemBackupHookState {
  groups: IBackupCatalogGroupView[];
  capabilities: ISystemBackupCapabilities;
  keepReceipt: IBackupKeepReceiptView | null;
  nightlyStatus: INightlyBackupStatusView | null;
  errorMessage: string;
  isLoading: boolean;
  isRefreshing: boolean;
  isCreating: boolean;
  isImporting: boolean;
  createProgress: IBackupProgressView | null;
  importProgress: IBackupProgressView | null;
  downloadProgress: IBackupDownloadProgressView | null;
  activeDeleteId: string;
  activePreviewId: string;
  activeRestoreId: string;
  refreshBackups: (options?: { initial?: boolean }) => Promise<ISystemBackupListResponseView>;
  createSystemBackup: (request: { sections: BackupSectionKey[] }) => Promise<ISystemBackupMutationResponseView>;
  importBackup: (file: File) => Promise<ISystemBackupMutationResponseView>;
  deleteBackup: (id: string) => Promise<ISystemBackupMutationResponseView>;
  downloadBackup: (id: string) => Promise<string>;
  previewRestore: (id: string, targetKind: string) => Promise<IRestorePreviewResponseView>;
  executeRestore: (id: string, targetKind: string, previewToken: string, confirmationText: string) => Promise<IRestoreExecuteResponseView>;
}
