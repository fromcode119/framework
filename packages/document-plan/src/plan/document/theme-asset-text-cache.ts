import { KeptAnswer } from '@fromcode119/core/process';
import { ServerApiHost } from '../../server-api/server-api-host';
import { ResponseDrain } from '../../server-api/response-drain';

/**
 * The text of a theme's own built files (`ui.css`, the head boot script) that the document inlines.
 *
 * They used to be fetched from the API on EVERY page: `next: { revalidate }` only takes effect inside
 * an RSC render, and the storefront document is a route handler, so each visitor paid two API round
 * trips for files that had not changed. A URL that carries the theme's asset stamp (a digest of its
 * built files) names immutable content, so it is kept in process memory; a rebuild changes the stamp
 * and therefore the key. "There is no such file" is such an answer too (most themes have no head script, and
 * every page asked for one). An unstamped URL is fetched every time, as before.
 */
export class ThemeAssetTextCache {
  private static readonly LIMIT = 32;
  private static readonly entries = new Map<string, KeptAnswer<string | null>>();

  /** The body of `url`, or null when it did not answer 200. */
  static async read(url: string, immutable: boolean): Promise<string | null> {
    if (!immutable) return (await ThemeAssetTextCache.fetchText(url)).text;
    const cached = ThemeAssetTextCache.entries.get(url);
    if (cached) return cached.read();
    const pending = ThemeAssetTextCache.fetchText(url).then(({ text, missing }) => {
      // A failed fetch is not remembered: the next page asks again.
      if (text === null && !missing) ThemeAssetTextCache.entries.delete(url);
      return text;
    }, (error) => {
      ThemeAssetTextCache.entries.delete(url);
      throw error;
    });
    ThemeAssetTextCache.entries.set(url, new KeptAnswer(pending));
    while (ThemeAssetTextCache.entries.size > ThemeAssetTextCache.LIMIT) {
      ThemeAssetTextCache.entries.delete(ThemeAssetTextCache.entries.keys().next().value as string);
    }
    return pending;
  }

  static clear(): void {
    ThemeAssetTextCache.entries.clear();
  }

  private static async fetchText(url: string): Promise<{ text: string | null; missing: boolean }> {
    const response = await ServerApiHost.transport().fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      ResponseDrain.discard(response);
      return { text: null, missing: response.status === 404 };
    }
    return { text: await response.text(), missing: false };
  }
}
