import { SystemBackupPageUtils } from '@/components/settings/backups/system-backup-page-utils';
import { Alert } from '@/components/ui/view/alert.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { ReactElement } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { Loader } from '@/components/ui/view/loader.client';
import { BackupCreateCard } from '@/components/settings/backups/view/backup-create-card.client';
import { BackupKeepCard } from '@/components/settings/backups/view/backup-keep-card.client';
import { PendingSavesBar } from '@/components/ui/view/pending-saves-bar.client';
import { BackupListCard } from '@/components/settings/backups/view/backup-list-card.client';
import { BackupOperatorNotesCard } from '@/components/settings/backups/view/backup-operator-notes-card.client';
import { BackupRestoreDialog } from '@/components/settings/backups/view/backup-restore-dialog.client';
import { BackupSummaryCard } from '@/components/settings/backups/view/backup-summary-card.client';
import { IThemeContextType } from '@/components/interfaces/theme-context-type.interface';
import { IBackupsPageControllerState } from '@/components/settings/backups/interfaces/backups-page-controller-state.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { CompactPageHeader } from '@/components/ui/view/compact-page-header.client';
import { FrameworkIcons } from '@fromcode119/react';

/**
 * Hook-free presentational class body of {@link BackupsPageClient}. The thin functional shim reads
 * `ThemeHooks.useTheme()` + `BackupsPageControllerHooks.useController()` and passes the resolved
 * `theme` + controller object in as props.
 */
export class BackupsPageClientView extends PureReactor {
  @prop declare theme: IThemeContextType['theme'];
  @prop declare controller: IBackupsPageControllerState;

  render(): ReactElement {
    const { controller } = this;

    if (controller.backupState.isLoading) {
      return <Loader fullPage label={AdminI18n.t('settings.components.indexingBackupInventory')} />;
    }

    return (
      <div className="flex flex-col h-full animate-in fade-in duration-500">
        <CompactPageHeader icon={<FrameworkIcons.Database size={18} strokeWidth={2} />} title={AdminI18n.t('settings.components.backups')} subtitle={AdminI18n.t('settings.components.systemSnapshotsRestorePreviewsAnd')} />

        <div className="fc-columns__stack pb-24">
          {controller.backupState.errorMessage ? (
            <Alert tone="danger" title={AdminI18n.t('settings.components.backupInventoryFailedToLoad')}>{controller.backupState.errorMessage}</Alert>
          ) : null}

          <BackupSummaryCard groups={controller.backupState.groups} capabilities={controller.backupState.capabilities} />

          <BackupKeepCard receipt={controller.backupState.keepReceipt} nightlyStatus={controller.backupState.nightlyStatus} />

          <BackupCreateCard
            capabilities={controller.backupState.capabilities}
            createSections={controller.createSections}
            isCreating={controller.backupState.isCreating}
            isImporting={controller.backupState.isImporting}
            createProgress={controller.backupState.createProgress}
            importProgress={controller.backupState.importProgress}
            onToggleSection={controller.toggleCreateSection}
            onApplyPreset={controller.applyCreatePreset}
            onCreate={controller.handleCreate}
            onImport={controller.handleImport}
          />

          <BackupListCard
            groups={controller.backupState.groups}
            capabilities={controller.backupState.capabilities}
            isRefreshing={controller.backupState.isRefreshing}
            downloadProgress={controller.backupState.downloadProgress}
            activeDeleteId={controller.backupState.activeDeleteId}
            activePreviewId={controller.backupState.activePreviewId}
            onRefresh={controller.handleRefresh}
            onDownload={controller.handleDownload}
            onRequestDelete={controller.handleRequestDelete}
            onRequestRestore={controller.handleRequestRestore}
          />

          <BackupOperatorNotesCard />
        </div>
        <PendingSavesBar />

        <ConfirmDialog
          isOpen={Boolean(controller.deleteCandidate)}
          onClose={controller.closeDeleteDialog}
          onConfirm={controller.handleDelete}
          isLoading={Boolean(controller.deleteCandidate) && controller.backupState.activeDeleteId === controller.deleteCandidate?.id}
          title={AdminI18n.t('settings.components.deleteBackupArchive')}
          description={controller.deleteCandidate ? AdminI18n.t('settings.components.deleteThisRemovesTheManaged', { displayName: SystemBackupPageUtils.getName(controller.deleteCandidate) }) : ''}
          confirmLabel={AdminI18n.t('settings.components.deleteBackup')}
          variant={ButtonVariant.DANGER}
        />

        <BackupRestoreDialog
          isOpen={Boolean(controller.restoreState.backup)}
          state={controller.restoreState}
          isPreviewing={Boolean(controller.restoreState.backup) && controller.backupState.activePreviewId === controller.restoreState.backup?.id}
          isRestoring={Boolean(controller.restoreState.backup) && controller.backupState.activeRestoreId === controller.restoreState.backup?.id}
          onClose={controller.closeRestoreDialog}
          onTargetScopeChange={controller.updateRestoreTargetScope}
          onTargetSlugChange={controller.updateRestoreTargetSlug}
          onConfirmationTextChange={controller.updateRestoreConfirmationText}
          onPreview={controller.handlePreviewRestore}
          onExecute={controller.handleExecuteRestore}
        />
      </div>
    );
  }
}
