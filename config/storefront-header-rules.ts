import { IStorefrontHeaderRule } from './interfaces/storefront-header-rule.interface';

/**
 * The headers every storefront response carries, in the one place both servers read: `next.config.ts`
 * hands `forNext()` to Next, and the direct server applies `forPath()` itself. Same rules, same order.
 */
export class StorefrontHeaderRules {
  private static readonly NEVER_FRAMED = [
    // Another site may not frame a page (a framed customer login is a clickjacking target), browsers may
    // not sniff a type, and full URLs do not leak to other sites as referrers. No CSP here: themes ship
    // their own scripts and styles.
    { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  ];

  private static readonly IMMUTABLE = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }];

  private static readonly RULES: IStorefrontHeaderRule[] = [
    { source: '/:path*', pattern: /^\/.*$/, headers: StorefrontHeaderRules.NEVER_FRAMED },
    // Hashed build chunks are content-addressed, so they cache for a year.
    { source: '/_next/static/:path*', pattern: /^\/_next\/static\/.*$/, headers: StorefrontHeaderRules.IMMUTABLE },
    // The storefront runtime bundle is content-addressed by the hash in its filename: a rebuild mints a new URL.
    { source: '/fc-runtime/:path*', pattern: /^\/fc-runtime\/.*$/, headers: StorefrontHeaderRules.IMMUTABLE },
    {
      // Documents and data routes revalidate (`private, no-cache` lets the browser use bfcache and still
      // check with the server). Not the hashed assets above, nor the theme and plugin UI assets the api
      // serves with their own cache policy: stamping `no-cache` on them made every returning visitor
      // download the theme's fonts again.
      source: '/((?!_next/static/|fc-runtime/|api/(?:v[0-9]+/)?themes/|api/(?:v[0-9]+/)?plugins/[^/]+/ui/).*)',
      pattern: /^\/(?!_next\/static\/|fc-runtime\/|api\/(?:v[0-9]+\/)?themes\/|api\/(?:v[0-9]+\/)?plugins\/[^/]+\/ui\/).*$/,
      headers: [{ key: 'Cache-Control', value: 'private, no-cache' }],
    },
  ];

  /** The shape Next's `headers()` config expects. */
  static forNext(): Array<{ source: string; headers: Array<{ key: string; value: string }> }> {
    return StorefrontHeaderRules.RULES.map((rule) => ({ source: rule.source, headers: rule.headers }));
  }

  /** The headers for a path, later rules replacing earlier ones of the same name, as Next applies them. */
  static forPath(pathname: string): Array<{ key: string; value: string }> {
    const merged = new Map<string, { key: string; value: string }>();
    for (const rule of StorefrontHeaderRules.RULES) {
      if (!rule.pattern.test(pathname)) continue;
      for (const header of rule.headers) merged.set(header.key.toLowerCase(), header);
    }
    return [...merged.values()];
  }
}
