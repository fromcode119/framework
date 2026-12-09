import { IStorefrontHeaderRule } from './interfaces/storefront-header-rule.interface';

/**
 * The headers every storefront response carries. The rules are DATA (`header-rules.json`), read
 * by every server that answers a storefront request: `next.config.ts` hands `forNext()` to Next, the direct
 * server applies `forPath()` itself, and the native storefront server loads the same file. One list, so the
 * servers cannot drift.
 *
 * Why each rule exists. The first: another site may not frame a page (a framed customer login is a
 * clickjacking target), browsers may not sniff a type, and full URLs do not leak to other sites as
 * referrers; no CSP here, themes ship their own scripts and styles. The second and third: hashed build
 * chunks and the runtime bundle are content-addressed, so they cache for a year. The fourth: documents and
 * data routes revalidate (`private, no-cache` lets the browser use bfcache and still check with the
 * server), except the hashed assets above and the theme and plugin UI assets the api serves with their own
 * cache policy: stamping `no-cache` on them made every returning visitor download the theme's fonts again.
 */
export class StorefrontHeaderRules {
  private static readonly RULES: IStorefrontHeaderRule[] = (require('./header-rules.json') as Array<{
    source: string; include: string; exclude: string[]; headers: Array<{ key: string; value: string }>;
  }>).map((rule) => ({
    source: rule.source,
    include: new RegExp(rule.include),
    exclude: rule.exclude.map((pattern) => new RegExp(pattern)),
    headers: rule.headers,
  }));

  /** The shape Next's `headers()` config expects. */
  static forNext(): Array<{ source: string; headers: Array<{ key: string; value: string }> }> {
    return StorefrontHeaderRules.RULES.map((rule) => ({ source: rule.source, headers: rule.headers }));
  }

  /** The headers for a path, later rules replacing earlier ones of the same name, as Next applies them. */
  static forPath(pathname: string): Array<{ key: string; value: string }> {
    const merged = new Map<string, { key: string; value: string }>();
    for (const rule of StorefrontHeaderRules.RULES) {
      if (!rule.include.test(pathname) || rule.exclude.some((pattern) => pattern.test(pathname))) continue;
      for (const header of rule.headers) merged.set(header.key.toLowerCase(), header);
    }
    return [...merged.values()];
  }
}
