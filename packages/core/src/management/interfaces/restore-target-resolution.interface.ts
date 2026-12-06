import { SnapshotType } from '@core/management/enums/snapshot-type.enum';
import { IBackupCatalogResolvedItem } from '@core/management/interfaces/backup-catalog-resolved-item.interface';
import { RestoreTarget } from '@core/management/restore-target';

export interface IRestoreTargetResolution {
  backup: IBackupCatalogResolvedItem;
  targetKind: RestoreTarget;
  targetLabel: string;
  targetPath: string;
  warnings: string[];
  previewToken: string;
  previewExpiresAt: string;
  requiredConfirmationText: string;
  snapshotType: SnapshotType;
}
