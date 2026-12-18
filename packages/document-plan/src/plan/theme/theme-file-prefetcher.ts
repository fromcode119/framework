import { ApiPathUtils, PagePrefetch } from '@fromcode119/core/client';
import { ServerApiHost } from '../../server-api/server-api-host';
import { ServerApi } from '../../server-api/server-api';
import { ResponseDrain } from '../../server-api/response-drain';
import { ThemePrefetchFileEntry } from './theme-prefetch-file-entry';

/**
 * The text of the theme files a page's blocks name, read before the render (theme.json `ui.prefetchFiles`)
 * and published under `PagePrefetch.fileKey(path)`. A block that shows a file's content (a listing, a
 * document, source code) could only load it after the storefront started, so the page went out with a
 * loading state where its main content belonged.
 *
 * Only the ACTIVE theme's own files are read: a value is a path inside the theme (`files/a.txt`), never an
 * address, and never climbs out of it. Only text is published, each file and the page as a whole capped,
 * because the payload rides in the page's HTML.
 */
export class ThemeFilePrefetcher {
  static readonly MAX_FILES = 8;

  static readonly MAX_BYTES = 1_000_000;

  private static readonly PATH = /^[\w-]+(?:\/[\w.-]+)+$/;

  static async prefetch(doc: unknown, theme: Record<string, any>, internalBase: string, results: Record<string, unknown>): Promise<void> {
    const slug = String(theme?.slug ?? '').trim();
    const entries = Array.isArray(theme?.ui?.prefetchFiles) ? (theme.ui.prefetchFiles as ThemePrefetchFileEntry[]) : [];
    if (!slug || !entries.length) return;
    const paths = ThemeFilePrefetcher.pathsOf(doc, entries);
    if (!paths.length) return;
    const headers = await ServerApi.buildForwardedAuthHeaders();
    let budget = ThemeFilePrefetcher.MAX_BYTES;
    const texts = await Promise.all(paths.map((path) => ThemeFilePrefetcher.read(`${internalBase}${ApiPathUtils.themeUiAssetPath(slug, path)}`, headers)));
    paths.forEach((path, index) => {
      const text = texts[index];
      if (text === null || text.length > budget) return;
      budget -= text.length;
      results[PagePrefetch.fileKey(path)] = text;
    });
  }

  /** The theme paths the page's blocks name in the declared fields, each once, at most MAX_FILES. */
  static pathsOf(doc: unknown, entries: readonly ThemePrefetchFileEntry[]): string[] {
    const record = ThemeFilePrefetcher.asRecord(doc);
    const content = record?.content;
    const blocks = Array.isArray(content) ? content : ((Object.values(ThemeFilePrefetcher.asRecord(content) || {}).find(Array.isArray) as unknown[]) || []);
    const found = new Set<string>();
    for (const raw of blocks) {
      const block = ThemeFilePrefetcher.asRecord(raw);
      const type = String(block?.type ?? '').trim();
      const data = ThemeFilePrefetcher.asRecord(block?.data) || block;
      for (const entry of entries) {
        if (!type || type !== String(entry?.block ?? '').trim()) continue;
        const field = String(entry?.field ?? '').split('.').map((part) => part.trim()).filter(Boolean);
        for (const value of ThemeFilePrefetcher.valuesAt(data, field)) {
          const path = String(value ?? '').trim().replace(/^\/+/, '');
          if (ThemeFilePrefetcher.PATH.test(path) && !path.split('/').includes('..')) found.add(path);
        }
      }
    }
    return [...found].slice(0, ThemeFilePrefetcher.MAX_FILES);
  }

  private static valuesAt(value: unknown, path: string[]): unknown[] {
    if (Array.isArray(value)) return value.flatMap((item) => ThemeFilePrefetcher.valuesAt(item, path));
    if (!path.length) return [value];
    const record = ThemeFilePrefetcher.asRecord(value);
    return record ? ThemeFilePrefetcher.valuesAt(record[path[0]], path.slice(1)) : [];
  }

  private static async read(url: string, headers: Record<string, string>): Promise<string | null> {
    try {
      const response = await ServerApiHost.transport().fetch(url, { cache: 'no-store', headers } as RequestInit);
      const type = String(response.headers.get('content-type') || '');
      if (!response.ok || !type.startsWith('text/')) {
        ResponseDrain.discard(response);
        return null;
      }
      return await response.text();
    } catch {
      return null;
    }
  }

  private static asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  }
}
