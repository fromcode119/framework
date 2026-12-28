import { CollectionAccess } from '@/lib/collection-access';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { ReactNode } from 'react';
import { Reactor, prop, state, bound } from '@fromcode119/react-class-components';

import { AdminCollectionUtils } from '@/lib/collection-utils';

import { EditHeader } from '@/components/collection/edit/view/edit-header.client';
import { EditRecordCrumbs } from '@/components/collection/edit/view/edit-record-crumbs.client';
import { CollectionListUtils } from '@/components/collection/list/utils';
import { RevisionModal } from '@/components/collection/edit/view/revision-modal.client';
import { EditFooter } from '@/components/collection/edit/view/edit-footer.client';
import { EditPageBody } from '@/components/collection/edit/edit-page-body';
import { EditPageDialogs } from '@/components/collection/edit/edit-page-dialogs';
import { StatePage } from '@/components/ui/view/state-page.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { FrameworkIcons } from '@fromcode119/react';
import { EditCollectionNotFound } from '@/components/collection/edit/edit-collection-not-found';
import { CollectionCreateDisabled } from '@/components/collection/edit/collection-create-disabled';
import { IRecordPanel } from '@/components/record-panel/interfaces/record-panel.interface';
import { RecordPanels } from '@/components/record-panel/record-panels';
import { CollectionEditStartingValues } from '@/components/collection/edit/view/collection-edit-starting-values.client';
import { CollectionEditPageLifecycle } from '@/components/collection/edit/view/collection-edit-page-lifecycle.client';
import { CollectionEditPageViewModelBuilder } from '@/components/collection/edit/view/collection-edit-page-view-model.client';
import { SiteScopeGate } from '@/components/view/site-scope-gate.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminPageRegistry } from '@/lib/appearance/admin-page-registry';
import { AdminPageKeys } from '@/lib/appearance/admin-page-keys';
import { NotificationContextStore } from '@/components/view/notification-context-store.client';
import { INotificationContextType } from '@/components/interfaces/notification-context-type.interface';
import { CollectionEditControllerBuilder } from '@/components/collection/edit/view/collection-edit-controller-builder.client';
import { RecordSkeleton } from '@/components/collection/edit/view/record-skeleton.client';

export class CollectionEditPageView extends Reactor {
  static contextType = NotificationContextStore.context;
  declare context: INotificationContextType | undefined;
  @prop declare pluginSlug: string;
  @prop declare slug: string;
  @prop declare id: string;
  @prop declare router: any;
  @prop declare searchParams: URLSearchParams;
  @prop declare collections: any;
  @prop declare settings: any;
  @prop declare theme: any;
  @prop declare user: any;
  /** The selected admin appearance; one that draws its own record editor replaces the body below. */
  @prop declare appearanceId: string;
  /** Set when this page is drawn in the record panel, over another page. */
  @prop declare panel?: IRecordPanel;
  /** Something on a new record was typed or chosen by hand, so closing it would lose work. */
  touched = false;
  /** The operator discarded the form, or deleted the record: leaving asks nothing. */
  abandoned = false;

  @state pluginSettings: Record<string, any> = {};
  /** The bound site's storefront, for the Preview link; '' until known. See SiteStorefrontClient. */
  @state siteStorefrontUrl = '';
  @state pluginSettingsSchema: Record<string, any> = {};
  @state status: { type: NotificationType; message: string; deleteRefused?: boolean } | null = null;
  @state loading = !this.isNewEntry || Boolean(this.duplicateFromId) || this.startsWithGivenValues;
  /** The record was asked for and did not come: missing, or not this operator's to open. */
  @state loadFailed = false;
  @state deleting = false;
  @state showDeleteConfirm = false;
  /** Form vs JSON view. Owned here; switched from the header's record menu. */
  @state advancedView = false;

  /**
   * Says something worked (a save, a restore, an unlock). The console's own record page says it in a notice in the corner that leaves by
   * itself; it was a bar in the page that pushed the record down and stayed there. An appearance that draws its
   * own editor shows `notice` where it chooses, so it still gets the message as the page's status.
   */
  announce(message: string): void {
    this.touched = false;
    RecordPanels.shared.wrote();
    if (AdminPageRegistry.shared.resolve(this.appearanceId, AdminPageKeys.COLLECTION_EDIT)) {
      this.status = { type: NotificationType.SUCCESS, message };
      return;
    }
    this.status = null;
    this.context?.notify(NotificationType.SUCCESS, AdminI18n.t('common.success'), message);
  }

  @bound private setAdvancedView(next: boolean): void {
    this.advancedView = next;
  }

  /**
   * The unlock is per RECORD, not per field: confirming once unlocks every overrideable read-only
   * field on this record. `readOnlyOverrideFields` stays as the list of what was unlocked — the API
   * uses it to allow system fields through the parser — but it is no longer what authorizes the save.
   */
  @state readOnlyOverrideFields: Record<string, true> = {};
  /**
   * A short-lived scoped GRANT, never the password. The account password used to live here for the
   * life of the page and ride along in every save payload.
   */
  @state readOnlyOverrideGrant = '';
  @state readOnlyOverrideTarget: { name: string; label: string } | null = null;
  @state readOnlyOverridePasswordTarget: { name: string; label: string } | null = null;
  @state readOnlyOverrideVerifying = false;
  @state formData: Record<string, any> = {};
  /**
   * The record exactly as loaded (and as last saved). `formData` is compared against this to tell
   * whether there is anything to save — see {@link CollectionEditDirtyState}. `null` until a record
   * loads, which is why a failed load claims no unsaved changes.
   */
  @state pristineFormData: Record<string, any> | null = null;
  /** Counts the times the saved record was read again after a write, so what is drawn from it asks again. */
  @state recordReads: number = 0;
  @state saving = false;
  @state fieldErrors: Record<string, string[]> = {};
  @state slugManuallyEdited = false;
  @state slugWarning: string | null = null;
  @state activeTab = this.initialActiveTab;
  @state selectedRevision: any | null = null;
  @state activeVersionId: number | null = null;
  @state revisions: any[] = [];
  @state revisionsLoading = false;
  @state hasMoreRevisions = false;
  @state revisionPage = 1;
  @state showOnlyChanges = true;
  @state restoringPermanently = false;
  @state changeSummary = '';

  private get isNewEntry(): boolean {
    return this.id === 'new';
  }

  /** A new record whose opener already filled something in; the form is drawn once it has it. */
  private get startsWithGivenValues(): boolean {
    return this.isNewEntry && CollectionEditStartingValues.given(this.searchParams);
  }

  private get duplicateFromId(): string {
    return this.isNewEntry ? String(this.searchParams.get('duplicateFrom') || '').trim() : '';
  }

  private get initialActiveTab(): string {
    const collection = AdminCollectionUtils.resolveCollection(this.collections, this.pluginSlug, this.slug);
    return collection?.admin?.tabs?.[0]?.name || 'general';
  }

  componentDidMount(): void {
    CollectionEditPageLifecycle.onMount(this);
  }

  componentDidUpdate(): void {
    CollectionEditPageLifecycle.run(this);
  }

  componentWillUnmount(): void {
    CollectionEditPageLifecycle.onUnmount(this);
  }

  updateState(key: string, value: unknown): void {
    (this as unknown as Record<string, unknown>)[key] = value;
  }

  render(): ReactNode {
    const pluginSlug = this.pluginSlug;
    const slug = this.slug;
    const id = this.id;
    const edit = CollectionEditPageViewModelBuilder.build(this);
    const collection = edit.collection;
    if (!collection) return <SiteScopeGate what={`/${pluginSlug}/${slug}`}><EditCollectionNotFound theme={edit.theme} slug={slug} pluginSlug={pluginSlug} /></SiteScopeGate>;

    // `admin.disableCreate` is a statement about who writes these rows, not a hint for one button on the
    // list page. Serving the create form here let a typed URL forge a record the runtime is supposed to own.
    if (edit.isNew && ((collection.admin as any)?.disableCreate === true || (collection as any).api?.create === false)) {
      return (
        <CollectionCreateDisabled
          theme={edit.theme}
          title={String(collection.displayName || collection.slug || slug)}
          description={(collection.admin as any)?.description}
          listHref={`/${pluginSlug}/${slug}`}
        />
      );
    }

    // What this user's role lets them do here — by the permission the collections API checks.
    const access = CollectionAccess.for(this.user, collection);
    if (edit.isNew && !access.canCreate) {
      return (
        <div className="fc-scope-notice">
          <span className="fc-scope-notice__text">{AdminI18n.t('collection.roleLacksCreate', { name: String(collection.displayName || slug) })}</span>
        </div>
      );
    }
    const canSave = edit.isNew ? access.canCreate : access.canUpdate;
    const AppearanceEditor = AdminPageRegistry.shared.resolve(this.appearanceId, AdminPageKeys.COLLECTION_EDIT);
    const dialogs = (
      <EditPageDialogs
        readOnlyOverrideTarget={edit.readOnlyOverrideTarget} setReadOnlyOverrideTarget={edit.setReadOnlyOverrideTarget}
        openReadOnlyOverridePasswordPrompt={edit.openReadOnlyOverridePasswordPrompt}
        readOnlyOverridePasswordTarget={edit.readOnlyOverridePasswordTarget} setReadOnlyOverridePasswordTarget={edit.setReadOnlyOverridePasswordTarget}
        handleReadOnlyOverridePasswordConfirm={edit.handleReadOnlyOverridePasswordConfirm} readOnlyOverrideVerifying={edit.readOnlyOverrideVerifying}
        showDeleteConfirm={edit.showDeleteConfirm} setShowDeleteConfirm={edit.setShowDeleteConfirm} handleDelete={edit.handleDelete} deleting={edit.deleting}
      />
    );
    if (AppearanceEditor) {
      // The appearance lays the record out; saving, deleting and its confirmation stay this page's.
      const controller = CollectionEditControllerBuilder.build(edit, { listHref: `/${pluginSlug}/${slug}`, recordHref: `/${pluginSlug}/${slug}/${this.id}`, canSave, canDelete: access.canDelete });
      return <>{<AppearanceEditor edit={controller} />}{dialogs}</>;
    }

    // The record is still on the way. Drawing the form now would print "Not filled in" over every
    // field it has, so the page holds the record's shape until the values are here to put in it.
    if (this.loading && (!edit.isNew || this.startsWithGivenValues)) return <>{<RecordSkeleton />}{dialogs}</>;
    if (this.loadFailed && !edit.isNew) {
      return (
        <StatePage icon={<FrameworkIcons.Alert size={18} />} title={AdminI18n.t('collection.edit.loadFailed')}
          actions={<Button variant={ButtonVariant.SECONDARY} onClick={() => window.history.back()}>{AdminI18n.t('common.goBack')}</Button>} />
      );
    }

    return (
      <div className="w-full flex flex-col animate-in fade-in duration-500">
        {canSave ? null : (
          <div className="fc-scope-notice">
            <span className="fc-scope-notice__text">{AdminI18n.t('collection.edit.viewOnly')}</span>
          </div>
        )}
        <EditPageBody
          edit={edit} slug={slug} id={id} pluginSlug={pluginSlug}
          advancedView={this.advancedView}
          crumbs={edit.isNew || this.panel ? null : (
            <EditRecordCrumbs
              pluginSlug={pluginSlug} slug={slug}
              listLabel={CollectionListUtils.resolveCollectionLabel(collection, slug)} title={edit.resolvedTitleValue || String(id)}
            />
          )}
          head={(opts?: { bare?: boolean; onEditDetails?: () => void }) => (
            <EditHeader
              bare={opts?.bare} onEditDetails={opts?.onEditDetails}
              collection={collection} pluginSlug={pluginSlug} slug={slug} id={id} isNew={edit.isNew} theme={edit.theme}
              resolvedTitleValue={edit.resolvedTitleValue} titleFieldName={edit.titleFieldName}
              formData={edit.formData} setFormData={edit.setFormData} getPreviewUrl={edit.getPreviewUrl} showPreview={edit.showPreview}
              statusOptions={edit.statusOptions} currentStatusValue={edit.currentStatusValue} currentStatusLabel={edit.currentStatusLabel} currentStatusTone={edit.currentStatusTone}
              handleInputChange={edit.handleInputChange}
              advancedView={this.advancedView} setAdvancedView={this.setAdvancedView}
              handleSubmit={edit.handleSubmit} commitStatus={edit.commitStatus} saving={edit.saving} setShowDeleteConfirm={edit.setShowDeleteConfirm}
              canSave={canSave} canDelete={access.canDelete} includeAction={access.allowsPluginAction}
              isDirty={edit.isDirty} saveBar={!edit.hideFooter && canSave}
              recordReads={edit.recordReads}
              openedSections={edit.openedSections} recordHref={`/${pluginSlug}/${slug}/${id}`} navigate={(href: string) => edit.router?.replace(href, { scroll: false })}
            />
          )}
          titleFieldName={edit.titleFieldName}
        />

        <RevisionModal
          selectedRevision={edit.selectedRevision} setSelectedRevision={edit.setSelectedRevision}
          showOnlyChanges={edit.showOnlyChanges} setShowOnlyChanges={edit.setShowOnlyChanges}
          formData={edit.formData} setFormData={edit.setFormData} theme={edit.theme} currentRevIndex={edit.currentRevIndex}
          revisions={edit.revisions} restoringPermanently={edit.restoringPermanently} handleHardRestore={edit.handleHardRestore}
          setActiveVersionId={edit.setActiveVersionId} setStatus={edit.setStatus}
          fields={collection?.fields || []}
        />

        {!edit.hideFooter && canSave && (
          <EditFooter
            collection={collection} theme={edit.theme} isNew={edit.isNew} onAbandon={() => { this.abandoned = true; }} discardHref={`/${pluginSlug}/${slug}`}
            handleSubmit={edit.handleSubmit} changeSummary={edit.changeSummary} setChangeSummary={edit.setChangeSummary} saving={edit.saving}
            router={edit.router} isDirty={edit.isDirty} inPanel={Boolean(this.panel)}
            saveError={edit.status?.type === NotificationType.ERROR && !edit.status.deleteRefused ? edit.status.message : ''}
          />
        )}

        {dialogs}
      </div>
    );
  }
}
