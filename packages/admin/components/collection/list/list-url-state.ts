import { CollectionListUtils } from '@/components/collection/list/utils';

/**
 * What a list is narrowed to, as it stands in its address: the page, the search, the status, the
 * archived view and each field filter. The address is what the browser's Back and a record's way back
 * return to, so a filter that is not in it is lost there.
 */
export class ListUrlState {
  private static readonly PAGE = 'page';
  private static readonly SEARCH = 'search';
  private static readonly STATUS = 'status';
  private static readonly ARCHIVED = 'archived';
  private static readonly FIELD_PREFIX = 'filter.';
  private static readonly ALL = 'all';

  static read(params: URLSearchParams) {
    const fieldFilters: Record<string, string> = {};
    params.forEach((value, key) => {
      if (key.startsWith(ListUrlState.FIELD_PREFIX)) fieldFilters[key.slice(ListUrlState.FIELD_PREFIX.length)] = value;
    });
    return {
      page: CollectionListUtils.parsePageQueryValue(params.get(ListUrlState.PAGE)),
      search: String(params.get(ListUrlState.SEARCH) || '').trim(),
      statusFilter: params.get(ListUrlState.STATUS) || ListUrlState.ALL,
      showArchived: params.get(ListUrlState.ARCHIVED) === '1',
      fieldFilters,
    };
  }

  /** `current` with the list's own parameters replaced; anything else in the address (`view`) stays. */
  static write(current: URLSearchParams, state: {
    page: number; search: string; statusFilter: string; showArchived: boolean; fieldFilters: Record<string, string>;
  }): string {
    const next = new URLSearchParams(current.toString());
    Array.from(next.keys()).filter((key) => key.startsWith(ListUrlState.FIELD_PREFIX)).forEach((key) => next.delete(key));
    const set = (key: string, value: string) => (value ? next.set(key, value) : next.delete(key));
    set(ListUrlState.PAGE, state.page > 1 ? String(state.page) : '');
    set(ListUrlState.SEARCH, String(state.search || '').trim());
    set(ListUrlState.STATUS, state.statusFilter === ListUrlState.ALL ? '' : state.statusFilter);
    set(ListUrlState.ARCHIVED, state.showArchived ? '1' : '');
    Object.entries(state.fieldFilters || {}).forEach(([name, value]) => {
      set(`${ListUrlState.FIELD_PREFIX}${name}`, value === ListUrlState.ALL ? '' : value);
    });
    return next.toString();
  }
}
