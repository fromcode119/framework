import { ImpersonalVisitor } from '../impersonal-visitor';
import { FrameworkSitePage } from '../resolution/framework-site-page';
import { PayloadFingerprint } from '../resolution/payload-fingerprint';
import { AdvertisingParams } from './advertising-params';

/**
 * Which storefront documents may be kept for anonymous visitors, and the key each is kept under — decided the same
 * way wherever the document is drawn, so the storefront and the native front keep a page under one key.
 *
 * The key carries the site's content revision (`/system/frontend` → `contentRevision`), a fingerprint of that whole
 * payload, the origin (scheme AND host), the path, the query without what an advertisement added to it
 * (`AdvertisingParams`), the locale cookie and the response encoding. Nothing in
 * it is time-based: an entry goes stale when the site changes, never when a clock says so.
 */
export class DocumentCacheKey {
  /** Query parameters that only choose the language, which the key already carries. */
  private static readonly NEUTRAL_PARAMS = new Set(['locale', 'lang']);

  /**
   * A request whose document may be read from, and written to, the cache. One with a visitor pass may: all the pass
   * changes is which features are open, and the key carries those.
   */
  static cacheable(method: string, cookieNames: Iterable<string>, searchParams: URLSearchParams): boolean {
    if (method !== 'GET' && method !== 'HEAD') return false;
    for (const name of cookieNames) if (ImpersonalVisitor.PERSONAL_COOKIES.has(name)) return false;
    for (const key of searchParams.keys()) if (!DocumentCacheKey.NEUTRAL_PARAMS.has(key) && !AdvertisingParams.has(key)) return false;
    return true;
  }

  /**
   * A request whose server fetches carry nothing personal: no session or preview cookie, and no visitor pass. Its WHOLE document may still
   * depend on its query (above), but the site-wide payloads the render reads are keyed by their own arguments and
   * never by the query, so they may be shared.
   */
  static impersonal(method: string, cookieNames: Iterable<string>): boolean {
    if (method !== 'GET' && method !== 'HEAD') return false;
    for (const name of cookieNames) if (ImpersonalVisitor.isAbout(name)) return false;
    return true;
  }

  /**
   * The key for one URL, as one site, in one language and encoding, at one revision. Null for an address that
   * carries a credential (`FrameworkSitePage.isCredentialPath`): it is never kept.
   */
  static key(args: { origin: string; pathname: string; searchParams: URLSearchParams; locale: string; encoding: string; frontend: Record<string, unknown> | null }): string | null {
    if (FrameworkSitePage.isCredentialPath(args.pathname)) return null;
    const revision = String(args.frontend?.contentRevision ?? '');
    if (!revision) return null;
    const frontend = args.frontend as Record<string, unknown>;
    const fingerprint = `${PayloadFingerprint.ofSite(frontend)}.${PayloadFingerprint.ofFeatures(frontend)}`;
    const query = [...args.searchParams.entries()].filter(([name]) => !AdvertisingParams.has(name)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
    return [args.origin.toLowerCase(), args.pathname, query, args.locale, args.encoding, revision, fingerprint].join('|');
  }

  /** The encoding a document is answered in for this `Accept-Encoding`: `br`, `gzip` or '' (identity). */
  static encoding(acceptEncoding: string | null | undefined): string {
    const accepts = String(acceptEncoding || '').toLowerCase();
    if (/\bbr\b/.test(accepts)) return 'br';
    if (/\bgzip\b/.test(accepts)) return 'gzip';
    return '';
  }
}
