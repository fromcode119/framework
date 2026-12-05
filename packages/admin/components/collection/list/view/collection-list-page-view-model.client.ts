import { NotificationType } from '@/components/enums/notification-type.enum';
import { ExportFormat } from '@/components/collection/list/enums/export-format.enum';
import { AdminCollectionUtils } from '@/lib/collection-utils';
import { AdminUrlUtils } from '@/lib/url-utils';
import { CollectionAccess } from '@/lib/collection-access';
import { CollectionArchive, CollectionListScopes } from '@fromcode119/core/client';

import { CollectionListPageService } from '@/components/collection/list/page-service';
import { CollectionListLayout } from '@/components/collection/list/collection-list-layout';
import { ListColumnDecorator } from '@/components/collection/list/list-column-decorator';
import { ListRecordChange } from '@/components/collection/list/list-record-change';
import { ListArrangement } from '@/components/collection/list/list-arrangement';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import type { ICollectionListPageViewModel } from '@/components/collection/list/interfaces/collection-list-page-view-model.interface';

/**
 * Assembles the `CollectionListPageViewModel` consumed by `CollectionListPageProps.build`. Derived
 * values (status field/options, columns, filter fields) are computed here per render — they are cheap
 * and pure. `self` is the `CollectionListPageView` instance (typed loosely to avoid a circular import).
 */
export class CollectionListPageViewModelBuilder {
  static build(self: any): ICollectionListPageViewModel {
    const { pluginSlug, slug, router, settings, theme } = self.props;
    const collection = AdminCollectionUtils.resolveCollection(self.props.collections, pluginSlug, slug);
    const resolvedSlug = collection?.slug || slug;
    const slotSlug = (collection as any)?.unprefixedSlug || slug;
    const frontendUrl = AdminUrlUtils.resolvePreviewBaseUrl(settings, self.state.siteStorefrontUrl);

    const statusField = CollectionListPageService.resolveStatusField(collection);
    const statusOptions = CollectionListPageService.resolveStatusOptions(statusField);
    const allColumns = CollectionListPageService.buildAllColumns(collection);
    // A field the open list view decides offers no filter: it could only contradict the view.
    const fixed = CollectionListScopes.fixedFields(CollectionListScopes.opened(collection, self.props.searchParams?.get(CollectionListScopes.QUERY_PARAM)));
    const selectFilterFields = CollectionListPageService.resolveSelectFilterFields(collection).filter((field: any) => !fixed.includes(field.name));
    const layout = CollectionListLayout.from(collection);
    layout.reportRefused(resolvedSlug);
    const columnById = new Map(allColumns.map((col: any) => [col.id, col]));
    const ordered = self.state.visibleColumnIds.map((id: string) => columnById.get(id)).filter(Boolean);
    // Quick edit is offered only when it holds something the row does not already let the operator change
    // in place: a form repeating the one value that is a click away in its cell is the same control twice.
    const inPlace = (name: string) => layout.isInline(name) && self.state.visibleColumnIds.includes(name);
    const quickEditFields = layout.rowFields.some((entry) => !inPlace(entry.name)) ? layout.rowFields : [];
    const access = CollectionAccess.forList(self.props.user, collection);
    const cellContext = {
      collection, layout, access, resolvedSlug, theme, pluginSettings: self.state.pluginSettings,
      onSaved: () => self.fetchData(self.state.page),
      recordHref: (row: any) => `/${pluginSlug}/${slug}/${row.id}`,
    };
    const cardCells = ListColumnDecorator.cells(allColumns, cellContext);
    const columns = ListColumnDecorator.decorate(ordered.length ? ordered : allColumns.slice(0, 1), { ...cellContext, metaCells: cardCells });
    const arrangement = layout.groupField || layout.orderField
      ? new ListArrangement(layout.groupField, layout.orderField, self.state.groups, AdminI18n.t('collection.list.noGroup'))
      : null;
    const byOrder = Boolean(layout.orderField) && self.state.sort === layout.orderField;
    const data = arrangement ? arrangement.arrange(self.state.data, byOrder) : self.state.data;
    const unfiltered = !self.state.debouncedSearch && self.state.statusFilter === 'all' && !self.state.showArchived
      && Object.values(self.state.fieldFilters || {}).every((value) => value === 'all');

    return {
      router, settings, theme, collection, resolvedSlug, slotSlug,
      pageSize: self.pageSize, frontendUrl, access,
      data, pluginSettings: self.state.pluginSettings, total: self.state.total, loading: self.state.loading,
      loadError: self.state.loadError,
      search: self.state.search, setSearch: (v: any) => self.updateState('search', v),
      page: self.state.page, setPage: (v: any) => self.updateState('page', v),
      sort: self.state.sort, handleSort: (newSort: string) => self.handleSort(newSort),
      selectedIds: self.state.selectedIds, setSelectedIds: (v: any) => self.updateState('selectedIds', v),
      statusFilter: self.state.statusFilter, setStatusFilter: (v: any) => self.updateState('statusFilter', v),
      archivable: CollectionArchive.isArchivable(collection),
      showArchived: self.state.showArchived,
      setShowArchived: (v: boolean) => {
        self.updateState('selectedIds', []);
        self.updateState('page', 1);
        self.updateState('showArchived', v);
      },
      handleArchive: (ids: string[], archiving: boolean) => self.handleArchive(ids, archiving),
      fieldFilters: self.state.fieldFilters, setFieldFilters: (v: any) => self.updateState('fieldFilters', v),
      visibleColumnIds: self.state.visibleColumnIds, setVisibleColumnIds: (v: any) => self.updateState('visibleColumnIds', v),
      stickyColumnIds: self.state.stickyColumnIds, setStickyColumnIds: (v: any) => self.updateState('stickyColumnIds', v),
      
      quickEditExpandedId: self.state.quickEditExpandedId, setQuickEditExpandedId: (v: any) => self.updateState('quickEditExpandedId', v),
      quickEditLoadingId: self.state.quickEditLoadingId, setQuickEditLoadingId: (v: any) => self.updateState('quickEditLoadingId', v),
      quickEditSavingId: self.state.quickEditSavingId, setQuickEditSavingId: (v: any) => self.updateState('quickEditSavingId', v),
      quickEditData: self.state.quickEditData, setQuickEditData: (v: any) => self.updateState('quickEditData', v),
      quickEditInitialData: self.state.quickEditInitialData, setQuickEditInitialData: (v: any) => self.updateState('quickEditInitialData', v),
      quickEditStatus: self.state.quickEditStatus, setQuickEditStatus: (v: any) => self.updateState('quickEditStatus', v),
      quickEditFields, deleteDialogState: self.state.deleteDialogState, setDeleteDialogState: (v: any) => self.updateState('deleteDialogState', v),
      deleteLoading: self.state.deleteLoading, setDeleteLoading: (v: any) => self.updateState('deleteLoading', v),
      layout, cardCells, statusOptions,
      arrangement, arranged: byOrder && unfiltered,
      handleArrange: (changes: ListRecordChange[]) => self.handleArrange(changes),
      enterArrangeMode: () => self.enterArrangeMode(), allColumns, selectFilterFields, columns,
      setLoading: (v: any) => self.updateState('loading', v),
      fetchData: (targetPage?: number) => self.fetchData(targetPage),
      handleExport: (format: ExportFormat, ids?: string[]) => self.handleExport(format, ids),
      importRecords: (records: unknown[]) => self.importRecords(records),
      notifyError: (title: string, message: string) => self.context?.notify(NotificationType.ERROR, title, message)
    };
  }
}
