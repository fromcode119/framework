import { IBackupCatalogGroupView } from '@/components/settings/backups/interfaces/backup-catalog-group-view.interface';
import { IBackupKeepReceiptView } from '@/components/settings/backups/interfaces/backup-keep-receipt-view.interface';
import { ISystemBackupCapabilities } from '@/components/settings/backups/interfaces/system-backup-capabilities.interface';

export interface ISystemBackupListResponseView {
  groups: IBackupCatalogGroupView[];
  capabilities: ISystemBackupCapabilities;
  keepReceipt: IBackupKeepReceiptView | null;
}
