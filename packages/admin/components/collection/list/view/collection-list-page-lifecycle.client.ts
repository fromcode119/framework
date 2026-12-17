import { CollectionListScopes } from '@fromcode119/core/client';
import { SiteStorefrontClient } from '@/lib/tenants/site-storefront-client';
import { AdminServices } from '@/lib/admin-services';
import { AdminCollectionUtils } from '@/lib/collection-utils';

import { CollectionListPageService } from '@/components/collection/list/page-service';
import { CollectionListUtils } from '@/components/collection/list/utils';
import { ICollectionListPageViewProps } from '@/components/collection/list/interfaces/collection-list-page-view-props.interface';
import { ICollectionListPageViewState } from '@/components/collection/list/interfaces/collection-list-page-view-state.interface';
import { RecordOperations } from '@/components/collection/list/record-operations';
import { CollectionListLayout } from '@/components/collection/list/collection-list-layout';
import { ListUrlState } from '@/components/collection/list/list-url-state';

/**
 * Imperative lifecycle/effect logic for the collection list page, extracted from the former
 * `useCollectionListPage` hook. Each method is the class-component equivalent of one useEffect, with
 * an explicit changed-guard so it is idempotent (re-running with no change is a no-op). `self` is the
 * `CollectionListPageView` instance (typed loosely to avoid a circular import) exposing `props`,
 * `state`, `updateState`, `fetchData`, and the mutable `searchTimer`.
 */
export class CollectionListPageLifecycle {
  static onMount(self: any): void {
    CollectionListPageLifecycle.redirectIfGlobal(self);
    CollectionListPageLifecycle.syncVisibleColumns(self);
    CollectionListPageLifecycle.syncStickyColumns(self);
    const sortChanges = CollectionListPageLifecycle.syncSortDefault(self);
    CollectionListPageLifecycle.syncFieldFilters(self);
    CollectionListPageLifecycle.loadPluginSettings(self);
    self.loadGroups();
    SiteStorefrontClient.current().then((siteStorefrontUrl) => self.setState({ siteStorefrontUrl }));
    CollectionListPageLifecycle.syncStateToUrl(self);
    // A sort about to change fetches on that change (maybeFetch); fetching now as well sent a first,
    // unsorted request whose answer could arrive last.
    if (!sortChanges) self.fetchData(self.state.page);
  }

  static onUpdate(self: any, prevProps: ICollectionListPageViewProps, prevState: ICollectionListPageViewState): void {
    const collectionContextChanged =
      prevProps.collections !== self.props.collections ||
      prevProps.pluginSlug !== self.props.pluginSlug ||
      prevProps.slug !== self.props.slug;

    if (collectionContextChanged) {
      CollectionListPageLifecycle.redirectIfGlobal(self);
      CollectionListPageLifecycle.syncVisibleColumns(self);
    CollectionListPageLifecycle.syncStickyColumns(self);
      CollectionListPageLifecycle.syncSortDefault(self);
      CollectionListPageLifecycle.syncFieldFilters(self);
      CollectionListPageLifecycle.loadPluginSettings(self);
      self.loadGroups();
    }

    const query = self.props.searchParams.toString();
    // An address this list did not write itself (a link, Back, the menu) says what the list now shows.
    const openedElsewhere = prevProps.searchParams.toString() !== query && !CollectionListPageLifecycle.wasWritten(self, query);
    if (openedElsewhere) CollectionListPageLifecycle.syncStateFromUrl(self);
    else if (CollectionListPageLifecycle.narrowingChanged(self, prevState)) CollectionListPageLifecycle.syncStateToUrl(self);
    // Another list view is another list: it opens on its first page, with its own records.
    if (CollectionListPageLifecycle.viewOf(prevProps) !== CollectionListPageLifecycle.viewOf(self.props)) {
      self.updateState('fieldFilters', Object.fromEntries(Object.keys(self.state.fieldFilters || {}).map((name) => [name, 'all'])));
      if (self.state.page !== 1) self.updateState('page', 1);
      else self.fetchData(1);
    }

    if (prevState.search !== self.state.search) CollectionListPageLifecycle.scheduleSearchDebounce(self);

    CollectionListPageLifecycle.maybeFetch(self, prevProps, prevState);
  }

  static onUnmount(self: any): void {
    if (self.searchTimer) clearTimeout(self.searchTimer);
  }

  private static collectionOf(self: any): any {
    return AdminCollectionUtils.resolveCollection(self.props.collections, self.props.pluginSlug, self.props.slug);
  }

  private static resolvedSlugOf(self: any): string {
    const collection = CollectionListPageLifecycle.collectionOf(self);
    return collection?.slug || self.props.slug;
  }

  private static redirectIfGlobal(self: any): void {
    const collection = CollectionListPageLifecycle.collectionOf(self);
    if (collection?.type === 'global') self.props.router.replace(`/${self.props.pluginSlug}/${self.props.slug}/settings`);
  }

  private static syncVisibleColumns(self: any): void {
    const collection = CollectionListPageLifecycle.collectionOf(self);
    const allColumns = CollectionListPageService.buildAllColumns(collection);
    if (!allColumns.length) return;
    const next = CollectionListPageService.resolveVisibleColumnIds({
      allColumns,
      adminDefaultColumns: collection?.admin?.defaultColumns,
      persistedColumns: AdminServices.getInstance().uiPreference.readCollectionColumns(self.props.pluginSlug, CollectionListPageLifecycle.resolvedSlugOf(self))
    });
    if (!CollectionListUtils.areStringArraysEqual(self.state.visibleColumnIds, next)) self.updateState('visibleColumnIds', next);
  }

  private static syncStickyColumns(self: any): void {
    const persisted = AdminServices.getInstance().uiPreference.readCollectionStickyColumns(
      self.props.pluginSlug,
      CollectionListPageLifecycle.resolvedSlugOf(self),
    );
    if (!CollectionListUtils.areStringArraysEqual(self.state.stickyColumnIds, persisted)) {
      self.updateState('stickyColumnIds', persisted);
    }
  }

  /**
   * Sets the saved sort, else the collection's default, else its order field (a list arranged by hand
   * opens in that arrangement); true when that changes the current sort.
   */
  private static syncSortDefault(self: any): boolean {
    const collection = CollectionListPageLifecycle.collectionOf(self);
    if (!collection) return false;
    const persisted = AdminServices.getInstance().uiPreference.readCollectionSort(self.props.pluginSlug, CollectionListPageLifecycle.resolvedSlugOf(self));
    const next = persisted || String((collection?.admin as any)?.defaultSort || '') || CollectionListLayout.from(collection).orderField;
    if (!next || next === self.state.sort) return false;
    self.updateState('sort', next);
    return true;
  }

  private static viewOf(props: ICollectionListPageViewProps): string {
    return props.searchParams.get(CollectionListScopes.QUERY_PARAM) || '';
  }

  private static syncFieldFilters(self: any): void {
    const collection = CollectionListPageLifecycle.collectionOf(self);
    const selectFilterFields = CollectionListPageService.resolveSelectFilterFields(collection);
    const fromUrl = ListUrlState.read(self.props.searchParams).fieldFilters;
    const next = Object.fromEntries(selectFilterFields.map((field: any) => [field.name, fromUrl[field.name] || 'all']));
    if (!CollectionListUtils.areStringRecordMapsEqual(self.state.fieldFilters, next)) self.updateState('fieldFilters', next);
  }

  private static loadPluginSettings(self: any): void {
    // Plugin settings are an administrators' route; for anyone else the request is refused and the
    // preview links simply go without the plugin's route prefix.
    if (!self.props.user?.roles?.includes('admin')) return;
    const collection = CollectionListPageLifecycle.collectionOf(self);
    RecordOperations.loadPluginSettings(collection?.pluginSlug)
      .then((response) => self.updateState('pluginSettings', response))
      .catch((error) => console.error('Failed to load plugin settings:', error));
  }

  private static syncStateFromUrl(self: any): void {
    const next = ListUrlState.read(self.props.searchParams);
    if (self.state.page !== next.page) self.updateState('page', next.page);
    if (self.state.debouncedSearch !== next.search) {
      self.updateState('search', next.search);
      self.updateState('debouncedSearch', next.search);
    }
    if (self.state.statusFilter !== next.statusFilter) self.updateState('statusFilter', next.statusFilter);
    if (self.state.showArchived !== next.showArchived) self.updateState('showArchived', next.showArchived);
    CollectionListPageLifecycle.syncFieldFilters(self);
  }

  private static narrowingChanged(self: any, prevState: any): boolean {
    return prevState.page !== self.state.page ||
      prevState.debouncedSearch !== self.state.debouncedSearch ||
      prevState.statusFilter !== self.state.statusFilter ||
      prevState.showArchived !== self.state.showArchived ||
      !CollectionListUtils.areStringRecordMapsEqual(prevState.fieldFilters, self.state.fieldFilters);
  }

  /** True for an address this list wrote and the router has only now handed back. */
  private static wasWritten(self: any, query: string): boolean {
    const index = self.writtenQueries.indexOf(query);
    if (index < 0) return false;
    self.writtenQueries.splice(0, index + 1);
    return true;
  }

  private static syncStateToUrl(self: any): void {
    const current = self.props.searchParams.toString();
    const nextQuery = ListUrlState.write(self.props.searchParams, {
      page: self.state.page,
      search: self.state.debouncedSearch,
      statusFilter: self.state.statusFilter,
      showArchived: self.state.showArchived,
      // Before the collection is known there are no filters to write, only the ones already there.
      fieldFilters: { ...ListUrlState.read(self.props.searchParams).fieldFilters, ...self.state.fieldFilters },
    });
    const href = nextQuery ? `${self.props.pathname}?${nextQuery}` : self.props.pathname;
    // Remembered for this tab, so the edit screen's way back returns to the list as it was.
    AdminServices.getInstance().uiPreference.writeCollectionListHref(self.props.pluginSlug, self.props.slug, href);
    // Against the address on its way, not the one still on screen: a filter undone before it lands must be written too.
    if (nextQuery === (self.writtenQueries[self.writtenQueries.length - 1] ?? current)) return;
    self.writtenQueries.push(nextQuery);
    self.props.router.replace(href, { scroll: false });
  }

  private static scheduleSearchDebounce(self: any): void {
    if (self.searchTimer) clearTimeout(self.searchTimer);
    self.searchTimer = setTimeout(() => {
      if (self.state.debouncedSearch !== self.state.search) {
        self.updateState('debouncedSearch', self.state.search);
        self.updateState('page', 1);
      }
    }, 500);
  }

  private static maybeFetch(self: any, prevProps: ICollectionListPageViewProps, prevState: ICollectionListPageViewState): void {
    const prevResolvedSlug = AdminCollectionUtils.resolveCollection(prevProps.collections, prevProps.pluginSlug, prevProps.slug)?.slug || prevProps.slug;
    const changed =
      prevState.debouncedSearch !== self.state.debouncedSearch ||
      prevState.page !== self.state.page ||
      prevState.sort !== self.state.sort ||
      prevState.statusFilter !== self.state.statusFilter ||
      prevState.showArchived !== self.state.showArchived ||
      prevResolvedSlug !== CollectionListPageLifecycle.resolvedSlugOf(self) ||
      !CollectionListUtils.areStringRecordMapsEqual(prevState.fieldFilters, self.state.fieldFilters);
    if (changed) self.fetchData(self.state.page);
  }
}
