import { ReactNode } from 'react';
import { GitBranch, Hammer, KeyRound, Play, RefreshCw } from 'lucide-react';
import { PlatformScopeGate } from '@/components/view/platform-scope-gate.client';
import { Button } from '@/components/ui/view/button.client';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { CompactPageHeader } from '@/components/ui/view/compact-page-header.client';
import { ListToolbar } from '@/components/ui/list-toolbar/view/list-toolbar.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { SourcesPageActions } from '@/app/sources/sources-page-actions.client';
import { SourcesTable } from '@/app/sources/components/view/sources-table.client';
import { EditSheet } from '@/components/ui/view/edit-sheet.client';
import { Hint } from '@/components/ui/view/hint.client';
import { BuildSourceForm } from '@/app/sources/components/view/build-source-form.client';
import { SharedTokenSheet } from '@/app/sources/components/view/shared-token-sheet.client';
import { SourceEditorMode } from '@/app/sources/enums/source-editor-mode.enum';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { Alert } from '@/components/ui/view/alert.client';

/**
 * The Sources screen: the repositories this platform builds from, as one searchable, filterable
 * table. The top of the chain — what it holds and does is in `SourcesPageState` and its actions.
 */
export class BuildOverview extends SourcesPageActions {
  /** The open form, so the drawer's Save can send what it holds. */
  private sourceForm: BuildSourceForm | null = null;

  static slots = ['admin.plugin.sources.content', 'admin.plugin.sources.overview', 'admin.plugin.sources.page.sources'];

  private get emptyMessage(): string {
    return this.builds.length ? AdminI18n.t('sources.noSourcesMatch') : AdminI18n.t('sources.useAddSourceToTrack');
  }

  /**
   * On a phone the three secondary actions show their icon only, as the collection list's Filters
   * button does: labelled buttons wrapped each label onto two lines. The primary keeps its words.
   */
  private renderHeaderActions(): ReactNode {
    const checkLabel = this.checking ? AdminI18n.t('sources.checking') : AdminI18n.t('sources.checkUpdates');
    const tokenLabel = AdminI18n.t('sources.githubToken');
    const buildLabel = this.triggering ? AdminI18n.t('sources.building2') : AdminI18n.t('sources.buildAll');
    return (
      <div className="flex items-center gap-2">
        <Button icon={<KeyRound size={14} />} onClick={this.openSharedToken} variant={ButtonVariant.OUTLINE} title={tokenLabel} aria-label={tokenLabel} className="whitespace-nowrap">
          <span className="hidden sm:inline">{tokenLabel}</span>
        </Button>
        <Button isLoading={this.checking} icon={<RefreshCw size={14} />} onClick={this.checkUpdates} variant={ButtonVariant.OUTLINE} title={checkLabel} aria-label={checkLabel} className="whitespace-nowrap">
          <span className="hidden sm:inline">{checkLabel}</span>
        </Button>
        <Button disabled={this.triggering} icon={<Play size={14} />} onClick={this.buildAll} variant={ButtonVariant.SECONDARY} title={buildLabel} aria-label={buildLabel} className="whitespace-nowrap">
          <span className="hidden sm:inline">{buildLabel}</span>
        </Button>
        <Button icon={<GitBranch size={14} />} onClick={this.openCreate} variant={ButtonVariant.PRIMARY} className="whitespace-nowrap">
          {AdminI18n.t('sources.addSource')}
        </Button>
      </div>
    );
  }

  private renderEditor(): ReactNode {
    if (!this.editorMode) return null;
    const editing = this.editorMode === SourceEditorMode.EDIT;
    return (
      <EditSheet
        isOpen
        title={editing ? AdminI18n.t('sources.edit2', { name: this.editingBuild?.slug || AdminI18n.t('sources.source') }) : AdminI18n.t('sources.addSource')}
        onClose={this.closeEditor}
        onSave={() => this.sourceForm?.submit()}
        saving={this.savingSource}
        error={this.editorError || undefined}
        saveLabel={editing ? AdminI18n.t('sources.saveSource') : AdminI18n.t('sources.createSource')}
        cancelLabel={AdminI18n.t('sources.cancel')}
      >
        <div className="fc-form-stack">
          <Hint>{editing ? AdminI18n.t('sources.updateRepositoryDetailsHereLeave') : AdminI18n.t('sources.pasteARepositoryUrl')}</Hint>
          <BuildSourceForm ref={(form) => { this.sourceForm = form; }} build={this.editingBuild} mode={this.editorMode} sharedToken={this.sharedToken} onSubmit={this.saveSource} />
        </div>
      </EditSheet>
    );
  }

  private renderRemoveConfirm(): ReactNode {
    const row = this.removing;
    return (
      <ConfirmDialog
        isOpen={row !== null}
        onClose={this.cancelRemove}
        onConfirm={this.confirmRemove}
        title={AdminI18n.t('sources.removeSourceTitle', { slug: row?.slug ?? '' })}
        description={AdminI18n.t('sources.areYouSureYouWant', { type: row?.type ?? '', slug: row?.slug ?? '' })}
        confirmLabel={AdminI18n.t('sources.remove')}
        variant={ButtonVariant.DANGER}
        isLoading={this.removeBusy}
      />
    );
  }

  render(): ReactNode {
    const matching = this.matchingRows;
    return (
      <PlatformScopeGate page what={AdminI18n.t('sources.sources')}>
        {/* No padding on the root: the sticky header spans the content column like every other screen's. */}
        <div className="w-full">
          <CompactPageHeader title={AdminI18n.t('sources.sources')} subtitle={AdminI18n.t('sources.theRepositoriesThisPlatformBuilds')} icon={<Hammer size={20} />} actions={this.renderHeaderActions()} />
          <div className="py-6 fc-page-stack">
            {this.error ? (
              <Alert tone="danger">{this.error}</Alert>
            ) : null}
            <ListToolbar search={this.search} onSearch={this.setSearch} placeholder={AdminI18n.t('sources.searchSources')} theme={this.theme} filters={this.filters} total={matching.length} />
            <SourcesTable
              rows={this.pageRows}
              loading={this.loading}
              emptyMessage={this.loading ? AdminI18n.t('sources.loadingBuildStatus') : this.emptyMessage}
              openId={this.openId}
              page={this.currentPage}
              limit={BuildOverview.PAGE_SIZE}
              totalDocs={matching.length}
              buildingId={this.buildingId}
              onPageChange={this.setPage}
              onToggle={this.toggleRow}
              onBuild={this.buildOne}
              onEdit={this.openEdit}
              onRemove={this.requestRemove}
            />
          </div>
        </div>
        {this.renderEditor()}
        <SharedTokenSheet isOpen={this.sharedTokenOpen} stored={this.sharedToken} rows={this.rows} onClose={this.closeSharedToken} onChanged={this.sharedTokenChanged} />
        {this.renderRemoveConfirm()}
      </PlatformScopeGate>
    );
  }
}
