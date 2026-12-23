import { CollectionEditDerivations } from '@/components/collection/edit/view/collection-edit-derivations.client';
import { CollectionEditPageHandlers } from '@/components/collection/edit/view/collection-edit-page-handlers.client';
import { CollectionEditRecordReload } from '@/components/collection/edit/view/collection-edit-record-reload.client';
import { RecordPanels } from '@/components/record-panel/record-panels';
import { ICollectionEditPageViewModel } from '@/components/collection/edit/interfaces/collection-edit-page-view-model.interface';

/**
 * Assembles the `CollectionEditPageViewModel` consumed by the edit-page subcomponents (header, body,
 * footer, dialogs, revision modal). `self` is the `CollectionEditPageView` instance, typed loosely to
 * avoid a circular import. Setters wrap `self.updateState`; handlers delegate to the handler class.
 */
export class CollectionEditPageViewModelBuilder {
  static build(self: any): ICollectionEditPageViewModel {
    const d = CollectionEditDerivations.build(self);
    const s = self.state;
    return {
      router: self.props.router, theme: self.props.theme, settings: self.props.settings,
      collection: d.collection, resolvedSlug: d.resolvedSlug, isNew: d.isNew,
      pluginSettings: s.pluginSettings,
      pluginSettingsSchema: s.pluginSettingsSchema,
      status: s.status, setStatus: (v) => self.updateState('status', v),
      deleting: s.deleting,
      showDeleteConfirm: s.showDeleteConfirm, setShowDeleteConfirm: (v) => self.updateState('showDeleteConfirm', v),
      readOnlyOverrideFields: s.readOnlyOverrideFields,
      readOnlyOverrideGranted: Boolean(s.readOnlyOverrideGrant),
      readOnlyOverrideTarget: s.readOnlyOverrideTarget, setReadOnlyOverrideTarget: (v) => self.updateState('readOnlyOverrideTarget', v),
      readOnlyOverridePasswordTarget: s.readOnlyOverridePasswordTarget, setReadOnlyOverridePasswordTarget: (v) => self.updateState('readOnlyOverridePasswordTarget', v),
      readOnlyOverrideVerifying: s.readOnlyOverrideVerifying,
      // `setFormData` is handed to plugin slot/field components, whose prop type is React's
      // `Dispatch<SetStateAction<Record<string, any>>>` — so they legitimately call it with an UPDATER
      // FUNCTION (`setFormData(prev => ({ ...prev, x }))`). Passing that straight to `updateState`
      // stored the FUNCTION as `formData`; every field then read from a function (no own keys) and the
      // whole form rendered blank. On one plugin's orders screen a status field component does exactly this,
      // which is why orders came up empty while collections without such a component were fine.
      // NOTE: the `typeof v === 'function'` test is not a defensive contract guard — `SetStateAction`
      // is a value|updater union, so discriminating it is the contract.
      formData: s.formData,
      // A slug that arrives here (an imported or hand-edited Record JSON, a plugin component) was chosen,
      // not derived: it stops the title-to-slug generation exactly as typing in the slug field does.
      // Without this an imported `"slug": "mobile"` on a new record was overwritten from its name.
      setFormData: (v) => self.setState((prev: any) => {
        const formData = typeof v === 'function' ? (v as (p: any) => any)(prev.formData) : v;
        const chosenSlug = Boolean(formData?.slug) && formData.slug !== prev.formData?.slug;
        return chosenSlug ? { formData, slugManuallyEdited: true } : { formData };
      }),
      handleSubmit: (e, summary) => CollectionEditPageHandlers.handleSubmit(self, e, summary),
      commitStatus: (value) => CollectionEditPageHandlers.commitStatus(self, value),
      reloadRecord: async () => {
        const changed = await CollectionEditRecordReload.reload(self);
        RecordPanels.shared.wrote();
        return changed;
      },
      recordReads: s.recordReads,
      saving: s.saving, fieldErrors: s.fieldErrors,
      resolvedTitleValue: d.resolvedTitleValue, titleFieldName: d.sourceField, slugManuallyEdited: s.slugManuallyEdited, slugWarning: s.slugWarning,
      activeTab: s.activeTab, setActiveTab: (v) => self.updateState('activeTab', v),
      selectedRevision: s.selectedRevision, setSelectedRevision: (v) => self.updateState('selectedRevision', v),
      activeVersionId: s.activeVersionId, setActiveVersionId: (v) => self.updateState('activeVersionId', v),
      revisions: s.revisions, revisionsLoading: s.revisionsLoading, hasMoreRevisions: s.hasMoreRevisions,
      showOnlyChanges: s.showOnlyChanges, setShowOnlyChanges: (v) => self.updateState('showOnlyChanges', v),
      restoringPermanently: s.restoringPermanently,
      changeSummary: s.changeSummary, setChangeSummary: (v) => self.updateState('changeSummary', v),
      currentRevIndex: d.currentRevIndex,
      loadMoreRevisions: () => CollectionEditPageHandlers.loadMoreRevisions(self),
      handleHardRestore: (version) => CollectionEditPageHandlers.handleHardRestore(self, version),
      getPreviewUrl: () => CollectionEditPageHandlers.getPreviewUrl(self),
      sidebarFieldSections: d.sidebarFieldSections, standardMainFieldSections: d.standardMainFieldSections,
      fullWidthMainFieldSections: d.fullWidthMainFieldSections,
      moreSections: d.moreSections, footSections: d.footSections, openedSections: d.openedSections,
      handleInputChange: (name, value) => CollectionEditPageHandlers.handleInputChange(self, name, value),
      handlePatch: (partial) => CollectionEditPageHandlers.handlePatch(self, partial),
      handleDelete: () => CollectionEditPageHandlers.handleDelete(self),
      handleReadOnlyOverrideRequest: (target) => CollectionEditPageHandlers.handleReadOnlyOverrideRequest(self, target),
      openReadOnlyOverridePasswordPrompt: () => CollectionEditPageHandlers.openReadOnlyOverridePasswordPrompt(self),
      handleReadOnlyOverridePasswordConfirm: (password) => CollectionEditPageHandlers.handleReadOnlyOverridePasswordConfirm(self, password),
      hasDisablePermalink: d.hasDisablePermalink, showPreview: d.showPreview, showPermalink: d.showPermalink,
      isFullWidth: d.isFullWidth, hideFooter: d.hideFooter, isDirty: d.isDirty, hasSidebarFields: d.hasSidebarFields,
      renderSidebar: d.renderSidebar, hasBuiltInSidebarContent: d.hasBuiltInSidebarContent,
      statusOptions: d.statusOptions, currentStatusValue: d.currentStatusValue, currentStatusLabel: d.currentStatusLabel, currentStatusTone: d.currentStatusTone
    };
  }
}
