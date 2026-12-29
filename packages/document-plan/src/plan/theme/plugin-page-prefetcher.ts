import { ApiVersionUtils } from '@fromcode119/core/client';
import { ServerApiPaths } from '../../server-api/server-api-paths';
import { ThemeDataPrefetcher } from './theme-data-prefetcher';
import { PageEntryFetch } from './page-entry-fetch';
import { IAccountRecordRequest } from '../../interfaces/account-record-request.interface';
import { IResolvedDocOrigin } from '../../interfaces/resolved-doc-origin.interface';

/**
 * The records a PLUGIN's own page needs in its first response — the plugin's manifest `ui.pagePrefetch`
 * (see `IPluginPagePrefetchEntry` in core).
 *
 * A storefront component cannot fetch while the page is server-rendered, so a list a plugin page loads after
 * mount went out as a spinner. Each entry names one of the declaring plugin's OWN routes for pages of one
 * `recipe`; it is fetched here, before the render, and published under `<pluginSlug>:<key>` as
 * `{ query, data }`, where `query` is exactly what was asked (sorted). The component uses the payload only
 * when it would ask the same, so a payload never paints records the component would not show.
 *
 * An entry with a `block` applies to any page whose content holds that block — a page an operator composed
 * has no recipe, so its plugin block still painted empty until the browser loaded it.
 *
 * An entry with a `collection` instead applies to that plugin's own RECORD pages — a record the site
 * resolved at an address — and its route's `:field` segments take the record's own fields. A product page
 * rendered from the bare record went out without the pictures, which only its route resolves; it now starts
 * from the route's answer.
 *
 * Domain-agnostic: the plugin, its route and its parameters all come from the plugin's manifest; the
 * framework names no plugin and knows nothing about what the records are.
 */
export class PluginPagePrefetcher {
  /** In an entry's `account`: the record is behind the account's menu, which every section draws. */
  static readonly EVERY_SECTION = '*';

  static async prefetch(
    doc: unknown,
    plugins: unknown,
    requestSearch: string,
    internalBase: string,
    results: Record<string, unknown>,
    origin: IResolvedDocOrigin = { plugin: '', type: '' },
    locale = '',
    embeds: unknown = null,
  ): Promise<void> {
    const record = PluginPagePrefetcher.asRecord(doc);
    const recipe = String(record?.recipe ?? '').trim();
    const owner = PluginPagePrefetcher.token(origin.plugin);
    const type = PluginPagePrefetcher.token(origin.type);
    const blockTypes = PluginPagePrefetcher.blockTypesOf(record, embeds);
    if (!Array.isArray(plugins)) return;
    const address = new URLSearchParams(requestSearch);

    const requests: Array<Promise<void>> = [];
    for (const plugin of plugins) {
      const declared = PluginPagePrefetcher.asRecord(plugin);
      const slug = PluginPagePrefetcher.token(declared?.slug);
      const entries = PluginPagePrefetcher.asRecord(declared?.ui)?.pagePrefetch;
      if (!slug || !Array.isArray(entries)) continue;
      for (const raw of entries) {
        const entry = PluginPagePrefetcher.asRecord(raw);
        const key = PluginPagePrefetcher.token(entry?.key);
        const forRecipe = String(entry?.recipe ?? '').trim();
        const forCollection = String(entry?.collection ?? '').trim();
        const forBlock = String(entry?.block ?? '').trim();
        const everyPage = entry?.everyPage === true;
        // Every page, a recipe page of any plugin, a page holding the entry's block, or a record page of THIS
        // plugin's own collection — never another's.
        const applies = everyPage || (forRecipe
          ? forRecipe === recipe
          : forBlock
            ? blockTypes.has(forBlock)
            : Boolean(forCollection) && slug === owner && forCollection === type);
        const path = applies && key ? PluginPagePrefetcher.routeFor(String(entry?.path ?? '').trim(), forCollection && !forRecipe && !forBlock && !everyPage ? record : null) : '';
        if (!path) continue;
        const query = PluginPagePrefetcher.queryOf(entry, address);
        requests.push(PluginPagePrefetcher.fetchInto(results, slug, key, path, query, internalBase, locale, false));
      }
    }
    await Promise.allSettled(requests);
  }

  /**
   * What the account section `section` opens with: each plugin's entries that name it or every section (`account`), as
   * `<slug>:<key>` and the plugin's route.
   */
  static accountRequests(plugins: unknown, section: string): IAccountRecordRequest[] {
    const requests: IAccountRecordRequest[] = [];
    for (const plugin of Array.isArray(plugins) ? plugins : []) {
      const declared = PluginPagePrefetcher.asRecord(plugin);
      const slug = PluginPagePrefetcher.token(declared?.slug);
      const entries = PluginPagePrefetcher.asRecord(declared?.ui)?.pagePrefetch;
      if (!slug || !Array.isArray(entries)) continue;
      for (const raw of entries) {
        const entry = PluginPagePrefetcher.asRecord(raw);
        const key = PluginPagePrefetcher.token(entry?.key);
        if (!key || !Array.isArray(entry?.account) || ![section, PluginPagePrefetcher.EVERY_SECTION].some((name) => (entry.account as unknown[]).includes(name))) continue;
        const path = PluginPagePrefetcher.routeFor(String(entry.path ?? '').trim(), null);
        if (path) requests.push({ slug, key, path, query: PluginPagePrefetcher.queryOf(entry, new URLSearchParams()).toString() });
      }
    }
    return requests;
  }

  /** Those records, asked with the visitor's own session: only for an account page (`AccountPagePrefetcher`). */
  static async readAccount(requests: readonly IAccountRecordRequest[], internalBase: string, locale = ''): Promise<Record<string, unknown>> {
    const results: Record<string, unknown> = {};
    await Promise.allSettled(requests.map(({ slug, key, path, query }) => PluginPagePrefetcher.fetchInto(results, slug, key, path, new URLSearchParams(query), internalBase, locale, true)));
    return results;
  }

  private static async fetchInto(results: Record<string, unknown>, slug: string, key: string, path: string, query: URLSearchParams, internalBase: string, locale: string, personal: boolean): Promise<void> {
    const apiPath = ServerApiPaths.buildPluginPath(slug, path, query);
    const url = `${internalBase}${ApiVersionUtils.prefix()}${apiPath}`;
    const data = await (personal ? ThemeDataPrefetcher.fetchEntry(url, locale) : PageEntryFetch.read(url, locale));
    if (data !== undefined) results[`${slug}:${key}`] = { query: query.toString(), data };
  }

  /** The entry's fixed parameters plus those it takes from the page address, sorted — the form a component compares. */
  static queryOf(entry: Record<string, unknown> | null, address: URLSearchParams): URLSearchParams {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(PluginPagePrefetcher.asRecord(entry?.query) || {})) {
      const text = String(value ?? '').trim();
      if (name && text && Object(value) !== value) query.set(name, text);
    }
    for (const [from, to] of Object.entries(PluginPagePrefetcher.asRecord(entry?.requestQuery) || {})) {
      const value = String(address.get(from) ?? '').trim();
      const target = String(to ?? '').trim();
      if (from && target && value) query.set(target, value);
    }
    query.sort();
    return query;
  }

  /**
   * The entry's route, its `:field` segments filled from the record (`products/:slug`), or `''` when it is
   * not one of the plugin's own routes or names a field the record does not hold as one path segment. A
   * recipe page has no record: its route takes no fields.
   */
  static routeFor(path: string, record: Record<string, unknown> | null): string {
    const segments = path.split('/');
    const filled: string[] = [];
    for (const segment of segments) {
      if (!segment.startsWith(':')) {
        if (!PluginPagePrefetcher.isRoutePath(segment)) return '';
        filled.push(segment);
        continue;
      }
      const field = segment.slice(1);
      const value = record && PluginPagePrefetcher.isRoutePath(field) && Object(record[field]) !== record[field] ? String(record[field] ?? '').trim() : '';
      if (!value || value.includes('/') || value === '.' || value === '..') return '';
      filled.push(encodeURIComponent(value));
    }
    return filled.join('/');
  }

  /**
   * The block types a page's content holds. A page an operator composed (a CMS page carrying a plugin's block)
   * has no recipe, so an entry may name the BLOCK instead — the page then starts from the block's data too.
   *
   * `embeds` is the theme's `ui.blockEmbeds` — `{ <its block>: [<blocks that block draws inside it>] }`. A theme
   * block that draws a plugin's block within itself (a hero holding a signup form) holds that block as surely
   * as the content does, but the content names only the theme's: without the declaration, the plugin's entry
   * never applied and its block went out as a placeholder.
   */
  static blockTypesOf(record: Record<string, unknown> | null, embeds: unknown = null): Set<string> {
    const content = record?.content;
    const blocks = Array.isArray(content)
      ? content
      : (Object.values(PluginPagePrefetcher.asRecord(content) || {}).find(Array.isArray) as unknown[]) || [];
    const types = new Set<string>();
    for (const block of blocks) {
      const name = String(PluginPagePrefetcher.asRecord(block)?.type ?? '').trim();
      if (name) types.add(name);
    }
    const declared = PluginPagePrefetcher.asRecord(embeds);
    for (const name of [...types]) {
      const inner = declared?.[name];
      if (!Array.isArray(inner)) continue;
      for (const embedded of inner) {
        const token = String(embedded ?? '').trim();
        if (token) types.add(token);
      }
    }
    return types;
  }

  /** A plugin slug / entry key: one path-safe token. */
  private static token(raw: unknown): string {
    const value = String(raw ?? '').trim();
    return /^[a-z0-9][a-z0-9_-]*$/i.test(value) ? value : '';
  }

  /** A route below the plugin's base: path-safe segments only, never `..`, a scheme or a query. */
  private static isRoutePath(path: string): boolean {
    return /^[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_-]*)*$/i.test(path);
  }

  private static asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  }
}
