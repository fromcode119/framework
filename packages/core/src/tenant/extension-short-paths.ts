import { ApiPathUtils } from '@core/api/api-path-utils';

/**
 * Short root addresses an extension answers on every host of a site: `https://shop.com/r/<code>` instead
 * of `https://shop.com/api/plugins/<slug>/r/<code>`.
 *
 * A plugin claims a segment in its manifest (`"shortPaths": ["r"]`); the gateway sends `/<segment>/...`
 * on any routed host to that plugin's own api path `/<segment>/...`, with the Host unchanged, so the
 * plugin answers for the right site exactly as it does on the long address.
 *
 * Only one or two lowercase letters: the point is a short address, and neither the console nor the
 * storefront has a page at a one- or two-letter root. A storefront page with that slug is shadowed on
 * that host. The first plugin to claim a segment keeps it; a later claim is ignored.
 */
export class ExtensionShortPaths {
  static readonly SEGMENT = /^[a-z]{1,2}$/;

  /** Segment → plugin slug, from what each plugin declares. */
  static fromPlugins(plugins: Iterable<{ manifest?: { slug?: unknown; shortPaths?: unknown } | null; loadFailed?: boolean }>): Record<string, string> {
    const claims: Record<string, string> = {};
    for (const plugin of plugins) {
      if (plugin.loadFailed) continue;
      const slug = String(plugin.manifest?.slug ?? '').trim();
      const declared = plugin.manifest?.shortPaths;
      if (!slug || !Array.isArray(declared)) continue;
      for (const entry of declared) {
        const segment = String(entry ?? '').trim();
        if (ExtensionShortPaths.SEGMENT.test(segment) && !claims[segment]) claims[segment] = slug;
      }
    }
    return claims;
  }

  /** Only well-formed claims survive the trip through JSON. */
  static fromJson(raw: unknown): Record<string, string> {
    const claims: Record<string, string> = {};
    if (!raw || typeof raw !== 'object') return claims;
    for (const [segment, slug] of Object.entries(raw as Record<string, unknown>)) {
      const value = String(slug ?? '').trim();
      if (ExtensionShortPaths.SEGMENT.test(segment) && value) claims[segment] = value;
    }
    return claims;
  }

  /** The plugin api path a short address stands for, or null when the url is not a claimed one. */
  static upstream(claims: Readonly<Record<string, string>>, url: string): string | null {
    const match = /^\/([a-z]{1,2})(\/[^?#]*)?(\?.*)?$/.exec(String(url ?? ''));
    if (!match) return null;
    const slug = Object.prototype.hasOwnProperty.call(claims, match[1]) ? claims[match[1]] : '';
    if (!slug) return null;
    return `${ApiPathUtils.pluginPath(slug, `/${match[1]}${match[2] ?? ''}`)}${match[3] ?? ''}`;
  }
}
