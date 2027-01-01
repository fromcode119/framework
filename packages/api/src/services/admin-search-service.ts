import { PluginManager, SystemConstants } from '@fromcode119/core';
import { IDatabaseManager, PhysicalTableNameUtils } from '@fromcode119/database';
import { IAdminSearchResponse } from '@api/services/interfaces/admin-search-response.interface';
import { TenantUserScope } from '@api/services/request/tenant-user-scope';
import { AdminSearchRank } from '@api/services/admin-search-rank';
import { IAdminSearchResult } from '@api/services/interfaces/admin-search-result.interface';

/**
 * Global admin search — the data source behind the command palette. Fans out one LIKE query per
 * registered (non-hidden) plugin collection using the dialect-pushed `search` option, plus the
 * framework `users` and `people` tables, and returns a flat list, best answer first. Appearance-agnostic:
 * collections are discovered from the registry (never hardcoded), and the caller decides navigation.
 */
export class AdminSearchService {
  /**
   * Generic naming fields, in label-priority order. These are schema vocabulary the framework defines for
   * every collection — nothing here belongs to a business domain.
   *
   * This list used to continue with identifier names borrowed from installed plugins, which meant the
   * framework had to know what records those plugins keep in order to rank a search. It no longer does:
   * a field not named here is still searched, just ranked after the generic names (see below), so a
   * domain identifier remains findable without the framework having heard of it.
   */
  private static readonly GENERIC_NAME_FIELDS = [
    'name', 'title', 'fullName', 'companyName', 'email', 'code', 'label', 'slug',
  ];

  /** Registered as collections too, but answered only by `searchSystemPeople`, which knows who may see them. */
  private static readonly PEOPLE_LISTS: ReadonlySet<string> = new Set([SystemConstants.TABLE.USERS, SystemConstants.TABLE.PEOPLE]);
  private static readonly PER_SOURCE_LIMIT = 5;
  /** Read from each collection before the best are kept: the database answers in no order of merit. */
  private static readonly PER_SOURCE_READ = 40;
  /** Read instead when several words were typed: only one of them is asked of the database. */
  private static readonly PER_SOURCE_READ_WORDS = 200;
  private static readonly TOTAL_LIMIT = 30;
  private static readonly MIN_QUERY_LENGTH = 2;

  constructor(
    private readonly manager: PluginManager,
    private readonly db: IDatabaseManager,
  ) {}

  /** `accounts` is whose accounts the caller may see; without it the answer names nobody from the people lists. */
  async search(rawQuery: unknown, accounts: TenantUserScope | null): Promise<IAdminSearchResponse> {
    const query = String(rawQuery ?? '').trim();
    if (query.length < AdminSearchService.MIN_QUERY_LENGTH) return { query, results: [] };

    const results: IAdminSearchResult[] = [];
    if (accounts) await this.searchSystemPeople(query, accounts, results);
    await this.searchCollections(query, results);
    // Ranked across every source, and only then cut: the first collections asked used to fill the list, so
    // an order looked up by its number stood under whatever happened to be registered before it.
    const ranked = results
      .map((result, order) => ({ result, order, rank: AdminSearchRank.of(query, result.label) }))
      .sort((a, b) => a.rank - b.rank || a.order - b.order);
    return { query, results: ranked.slice(0, AdminSearchService.TOTAL_LIMIT).map((entry) => entry.result) };
  }

  /** Framework identity tables — searched directly (this is a framework-owned service). */
  private async searchSystemPeople(query: string, accounts: TenantUserScope, out: IAdminSearchResult[]): Promise<void> {
    try {
      const within = accounts.ids;
      const users = within?.length === 0 ? [] : await this.holding('users', ['email', 'first_name', 'last_name'], query, within ? { where: { id: { in: within } } } : {});
      for (const u of users.slice(0, AdminSearchService.PER_SOURCE_LIMIT)) {
        out.push({
          group: 'Users', source: 'users', pluginSlug: '',
          id: u.id,
          label: [u.first_name, u.last_name].filter(Boolean).join(' ') || String(u.email || ''),
          sublabel: String(u.email || ''),
        });
      }
    } catch { /* table shape drift must never break search */ }
    try {
      const people = await this.holding('people', ['display_name', 'first_name', 'last_name', 'email'], query);
      for (const p of people.slice(0, AdminSearchService.PER_SOURCE_LIMIT)) {
        out.push({
          group: 'People', source: 'people', pluginSlug: '',
          id: p.id,
          label: String(p.display_name || [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email || ''),
          sublabel: String(p.email || ''),
        });
      }
    } catch { /* ignore */ }
  }

  /**
   * The records whose columns together hold every word typed, in any order. The database looks for one
   * phrase in one column, so "name surname" found nobody: it is asked for the longest word, and the rest
   * are looked for in what it answers.
   */
  private async holding(table: string, columns: string[], query: string, options: Record<string, unknown> = {}): Promise<any[]> {
    const words = AdminSearchRank.words(query).sort((a, b) => b.length - a.length);
    const limit = words.length > 1 ? AdminSearchService.PER_SOURCE_READ_WORDS : AdminSearchService.PER_SOURCE_READ;
    const rows = await this.db.find(table, {
      ...options,
      search: { columns, value: words[0] },
      limit,
    });
    if (words.length === 1) return rows || [];
    return (rows || []).filter((row: any) => AdminSearchRank.holds(query, columns.map((column) => row[column] ?? row[this.toCamel(column)])));
  }

  /** Every registered, non-hidden plugin collection, matched on its title-ish text fields. */
  private async searchCollections(query: string, out: IAdminSearchResult[]): Promise<void> {
    for (const [, entry] of this.manager.registeredCollections) {
      const collection: any = entry.collection;
      if (collection?.admin?.hidden || AdminSearchService.PEOPLE_LISTS.has(String(collection?.slug))) continue;
      const fieldNames = this.searchableFields(collection);
      if (!fieldNames.length) continue;
      try {
        const rows = await this.holding(String(collection.slug), fieldNames.map((f) => this.toSnake(f)), query, { orderBy: { id: 'desc' } });
        const found = rows.map((row: any) => this.mapRow(collection, entry.pluginSlug, row, fieldNames));
        const rank = (result: IAdminSearchResult) => AdminSearchRank.of(query, result.label);
        out.push(...found.sort((a: IAdminSearchResult, b: IAdminSearchResult) => rank(a) - rank(b)).slice(0, AdminSearchService.PER_SOURCE_LIMIT));
      } catch { /* a single collection failing (missing table, dialect quirk) must never break search */ }
    }
  }

  private searchableFields(collection: any): string[] {
    const fields: any[] = Array.isArray(collection?.fields) ? collection.fields : [];
    const textFields = new Set(
      fields
        .filter((f) => ['text', 'email'].includes(String(f?.type)) && f?.name)
        .map((f) => String(f.name)),
    );
    // The collection's OWN declaration wins: `useAsTitle` is how a plugin already states which field
    // names a record.
    const useAsTitle = String(collection?.admin?.useAsTitle || '');
    const picked = AdminSearchService.GENERIC_NAME_FIELDS.filter((name) => textFields.has(name));
    if (useAsTitle && textFields.has(useAsTitle) && !picked.includes(useAsTitle)) picked.unshift(useAsTitle);

    // Then the collection's remaining text fields, in schema order. This is what keeps a domain
    // identifier searchable — the framework does not need its name, only the fact that it is text.
    for (const name of textFields) {
      if (picked.length >= 4) break;
      if (!picked.includes(name)) picked.push(name);
    }

    return picked.slice(0, 4);
  }

  private mapRow(collection: any, pluginSlug: string, row: any, fieldNames: string[]): IAdminSearchResult {
    const read = (name: string) => row?.[this.toSnake(name)] ?? row?.[name];
    const titleField = String(collection?.admin?.useAsTitle || '') || fieldNames[0];
    const label = String(read(titleField) || read(fieldNames[0]) || `#${row?.id}`);
    const sublabel = fieldNames.map(read).map((v) => String(v ?? '')).find((v) => v && v !== label) || '';
    return {
      group: this.groupLabel(collection, pluginSlug),
      source: String(collection?.slug || ''),
      pluginSlug: String(pluginSlug || ''),
      id: row?.id,
      label,
      sublabel,
    };
  }

  /**
   * A human group label — never a raw machine slug. Prefer a display name the owning collection
   * declares; otherwise humanize the slug (drop the `fcp_`/plugin prefix, split, Title Case) so the
   * palette shows a collection's label, not its prefixed slug or physical table name.
   */
  private groupLabel(collection: any, pluginSlug: string): string {
    const declared = collection?.admin?.label || collection?.labels?.plural || collection?.label || collection?.name;
    if (declared) return String(declared);
    const slug = String(collection?.slug || '').trim();
    if (!slug) return 'Records';
    const withoutPlatformPrefix = slug.startsWith(PhysicalTableNameUtils.PLATFORM_PREFIX)
      ? slug.slice(PhysicalTableNameUtils.PLATFORM_PREFIX.length)
      : slug;
    const stripped = withoutPlatformPrefix
      .replace(new RegExp(`^${String(pluginSlug || '').toLowerCase()}[-_]`), '');
    const words = (stripped || slug).split(/[-_]+/).filter(Boolean);
    if (!words.length) return 'Records';
    return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  private toCamel(column: string): string {
    return column.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  }

  private toSnake(name: string): string {
    return name.replace(/([A-Z])/g, '_$1').toLowerCase();
  }
}
