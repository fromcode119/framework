import { CoercionUtils } from '@core/utils/coercion-utils';

/**
 * The extension an api host answers at its root, host -> plugin slug.
 *
 * Read from untrusted places (a form, a stored row, the gateway's route JSON), so every entry is
 * checked here and only well-formed ones survive: a lowercase host and a slug in the plugin slug
 * format. Whether the host exists and is an api host is the owner's call (`TenantIdentity`).
 */
export class TenantHostPlugins {
  private static readonly SLUG = /^[a-z0-9][a-z0-9-]*$/;

  /** The map in an object or JSON text, keeping only well-formed entries. */
  static parse(value: unknown): Record<string, string> {
    const source = TenantHostPlugins.object(value);
    const bound: Record<string, string> = {};

    for (const [rawHost, rawSlug] of Object.entries(source)) {
      const host = CoercionUtils.toString(rawHost).trim().toLowerCase();
      const slug = CoercionUtils.toString(rawSlug).trim();
      if (host && TenantHostPlugins.SLUG.test(slug)) bound[host] = slug;
    }

    return bound;
  }

  /** Whether a value is a plugin slug. */
  static isSlug(value: unknown): boolean {
    return TenantHostPlugins.SLUG.test(CoercionUtils.toString(value).trim());
  }

  private static object(value: unknown): Record<string, unknown> {
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
    const raw = CoercionUtils.toString(value);
    if (!raw) return {};
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    } catch {
      return {};
    }
  }
}
