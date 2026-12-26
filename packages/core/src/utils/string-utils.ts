import { CoercionUtils } from '@core/utils/coercion-utils';

/**
 * String manipulation utilities.
 *
 * @example
 * StringUtils.slugify("Hello World!")       // "hello-world"
 * StringUtils.escapeHtml("<script>alert()") // "&lt;script&gt;alert()"
 * StringUtils.parseCsv("1,2,3")             // ["1", "2", "3"]
 */
export class StringUtils {
  /**
   * Merge and normalize one or more slug sources into a clean list: trim, lowercase, drop empties,
   * dedupe. Each source may be an array, a JSON-array string (e.g. the `users.roles` column), or a
   * single slug — callers never have to branch on the shape themselves.
   *
   * @example StringUtils.normalizeSlugList('["Admin"]', ['admin', ' partner ']) // ["admin", "partner"]
   */
  static normalizeSlugList(...sources: unknown[]): string[] {
    const flat: unknown[] = [];
    for (const source of sources) {
      if (Array.isArray(source)) {
        flat.push(...source);
      } else if (typeof source === 'string') {
        const parsed = CoercionUtils.parseJson<unknown>(source, null);
        Array.isArray(parsed) ? flat.push(...parsed) : flat.push(source);
      } else if (source != null) {
        flat.push(source);
      }
    }
    return [...new Set(flat.map((entry) => String(entry ?? '').trim().toLowerCase()).filter(Boolean))];
  }

  /**
   * Convert camelCase / mixed strings to snake_case.
   */
  static toSnakeCase(value: unknown): string {
    return String(value ?? '')
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase();
  }

  /**
   * Convert snake_case strings to camelCase.
   */
  static toCamelCase(value: unknown): string {
    return String(value ?? '')
      .toLowerCase()
      .replace(/_([a-z0-9])/g, (_, part) => String(part).toUpperCase());
  }

  /**
   * A declared name as ONE segment of a dictionary key: `stock-alerts` → `stockAlerts`,
   * `metadata.userId` → `metadataUserId`. A dot left in would be read as a step into the dictionary.
   */
  static toKeySegment(value: unknown): string {
    return String(value ?? '')
      .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
      .replace(/[^a-zA-Z0-9]+([a-zA-Z0-9])/g, (_, next) => String(next).toUpperCase());
  }

  /**
   * Recursively normalize object keys from snake_case to camelCase.
   */
  static toCamelCaseKeysDeep(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((entry) => StringUtils.toCamelCaseKeysDeep(entry));
    }

    if (!value || typeof value !== 'object') {
      return value;
    }
    // Only a plain object has keys to rename. A Date, a Buffer or a class instance is a value: walking its
    // own keys turned a database date into an empty object.
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      return value;
    }

    const source = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(source)) {
      const normalizedKey = String(key ?? '').replace(/_([a-z0-9])/g, (_, part) => String(part).toUpperCase());
      output[normalizedKey] = StringUtils.toCamelCaseKeysDeep(entry);
    }
    return output;
  }

  /** Latin letters that Unicode does not take apart into a plain letter and an accent. */
  private static readonly SPELLED: Record<string, string> = { æ: 'ae', œ: 'oe', ø: 'o', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

  private static readonly SPELLED_LETTERS = /[æœøßłđðþı]/g;

  /**
   * Convert text to a URL-safe slug.
   * Strips accents, lowercases, replaces whitespace/special chars with hyphens. A letter with no plain
   * form of its own is spelled out, so "Tagdækning" gives "tagdaekning" and not "tagdkning".
   */
  static slugify(text: unknown, fallback = 'item'): string {
    const slug = String(text ?? '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(StringUtils.SPELLED_LETTERS, (letter) => StringUtils.SPELLED[letter])
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');
    return slug || fallback;
  }

  /** Escape HTML special characters to prevent XSS. */
  static escapeHtml(value: unknown): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Parse a comma/semicolon/newline-separated string into a deduplicated array.
   */
  static parseCsv(value: unknown, fallback: string[] = []): string[] {
    const raw = String(value ?? '').trim();
    if (!raw) return fallback;
    const items = raw.split(/[,\n;]/g).map((item) => item.trim()).filter(Boolean);
    return items.length ? Array.from(new Set(items)) : fallback;
  }
}
