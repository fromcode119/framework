import { IAssistantCollectionContext } from '@ai/admin-assistant-runtime/interfaces/assistant-collection-context.interface';

/** Path traversal and object utility methods extracted from AdminAssistantRuntime. */
export class PathObjectHelpers {
  static parsePathSegments(path: string): Array<string | number> {
    const source = String(path || '').trim();
    if (!source) return [];
    const segments: Array<string | number> = [];
    const pattern = /([^[.\]]+)|\[(.*?)\]/g;
    let match: RegExpExecArray | null = null;
    while ((match = pattern.exec(source))) {
      const token = String(match[1] || match[2] || '').trim();
      if (!token) continue;
      segments.push(/^\d+$/.test(token) ? Number(token) : token);
    }
    return segments;
  }

  static normalizeConfigPathSegments(path: string): Array<string | number> {
    const segments = PathObjectHelpers.parsePathSegments(path);
    if (!segments.length) return [];
    const first = String(segments[0] ?? '').trim().toLowerCase();
    return first === 'config' ? segments.slice(1) : segments;
  }

  static getBySegments(source: any, segments: Array<string | number>): any {
    let cursor = source;
    for (const segment of segments) {
      if (cursor === null || cursor === undefined) return undefined;
      cursor = cursor[segment as any];
    }
    return cursor;
  }

  static setBySegments(target: any, segments: Array<string | number>, value: any): void {
    if (!target || typeof target !== 'object' || !segments.length) return;
    let cursor: any = target;
    for (let i = 0; i < segments.length - 1; i += 1) {
      const segment = segments[i];
      const next = segments[i + 1];
      if (cursor[segment as any] === undefined || cursor[segment as any] === null)
        cursor[segment as any] = typeof next === 'number' ? [] : {};
      cursor = cursor[segment as any];
    }
    cursor[segments[segments.length - 1] as any] = value;
  }

  static normalizePathKeyedObject(value: any): Record<string, any> {
    const source = value && typeof value === 'object' ? value : {};
    const normalized: Record<string, any> = {};
    for (const [rawKey, rawValue] of Object.entries(source)) {
      const key = String(rawKey || '').trim();
      if (!key) continue;
      if (key.includes('.') || key.includes('[')) {
        const segments = PathObjectHelpers.parsePathSegments(key);
        if (segments.length) { PathObjectHelpers.setBySegments(normalized, segments, rawValue); continue; }
      }
      normalized[key] = rawValue;
    }
    return normalized;
  }

  /** The whole top-level fields a path-keyed change produces, each starting from what the record holds. */
  static expandPaths(record: any, changes: Record<string, any>): Record<string, any> {
    const output: Record<string, any> = {};
    for (const [key, value] of Object.entries(changes)) {
      const segments = PathObjectHelpers.parsePathSegments(key);
      if (segments.some((segment) => ['__proto__', 'constructor', 'prototype'].includes(String(segment)))) throw new Error(`"${key}" is not a field.`);
      if (segments.length < 2 || Object.hasOwn(record, key)) { output[key] = value; continue; }
      const root = String(segments[0]);
      if (!Object.hasOwn(output, root) && Object.hasOwn(record, root)) output[root] = PathObjectHelpers.deepClone(record[root]);
      if (!PathObjectHelpers.leadsToOwnHolder(output, segments.slice(0, -1))) throw new Error(`"${key}" does not lead to an existing value.`);
      PathObjectHelpers.refuseInventedKey(key, output[root], segments.slice(1));
      PathObjectHelpers.setBySegments(output[root], segments.slice(1), value);
    }
    return output;
  }

  /** Every step is the value's own: a path by an inherited name (`toString.call`) would write into the language itself. */
  private static leadsToOwnHolder(source: any, segments: Array<string | number>): boolean {
    let cursor = source;
    for (const segment of segments) {
      if (cursor === null || typeof cursor !== 'object' || !Object.hasOwn(cursor, segment)) return false;
      cursor = cursor[segment];
    }
    return cursor !== null && typeof cursor === 'object';
  }

  /** A name nobody reads inside a row of a list (a block of a page) would be saved and change nothing on the site. */
  private static refuseInventedKey(key: string, field: any, inside: Array<string | number>): void {
    const name = inside[inside.length - 1];
    const holder = PathObjectHelpers.getBySegments(field, inside.slice(0, -1));
    if (typeof name === 'number' || !inside.some((segment) => typeof segment === 'number') || Object.hasOwn(holder, name)) return;
    throw new Error(`There is no "${name}" there. What stands there is ${JSON.stringify(holder).slice(0, 1500)}. Change one of these values: keep the rest of its text and replace only the part meant. To add something new, send the whole field.`);
  }

  /** What each key of a change replaces, and only the ones that differ. */
  static diffPaths(record: any, changes: Record<string, any>): Array<{ field: string; before: any; after: any }> {
    return Object.entries(changes)
      .map(([field, after]) => ({
        field,
        before: Object.hasOwn(record, field) ? record[field] : PathObjectHelpers.getBySegments(record, PathObjectHelpers.parsePathSegments(field)),
        after,
      }))
      .filter((entry) => JSON.stringify(entry.before) !== JSON.stringify(entry.after));
  }

  static objectContainsText(value: any, needle: string): boolean {
    const text = String(needle || '').trim().toLowerCase();
    if (!text) return false;
    if (typeof value === 'string') return value.toLowerCase().includes(text);
    if (Array.isArray(value)) return value.some((e) => PathObjectHelpers.objectContainsText(e, text));
    if (value && typeof value === 'object')
      return Object.values(value).some((e) => PathObjectHelpers.objectContainsText(e, text));
    return false;
  }

  static deepClone<T>(value: T): T {
    if (value === null || value === undefined) return value;
    return JSON.parse(JSON.stringify(value));
  }

  static readPathValue(source: any, path: string): any {
    const safeSource = source && typeof source === 'object' ? source : {};
    const normalizedPath = String(path || '').trim();
    if (!normalizedPath) return undefined;
    const tokens = normalizedPath.replace(/\[(\d+)\]/g, '.$1').split('.').map((t) => t.trim()).filter(Boolean);
    let cursor: any = safeSource;
    for (const token of tokens) {
      if (cursor === null || cursor === undefined) return undefined;
      cursor = cursor[token];
    }
    return cursor;
  }

  static pathsLikelySame(left: string, right: string): boolean {
    const a = String(left || '').trim().toLowerCase();
    const b = String(right || '').trim().toLowerCase();
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.endsWith(`.${b}`) || b.endsWith(`.${a}`)) return true;
    return false;
  }

  /** A field these records do not have would be shown as a change and saved nowhere. */
  static refuseUnknownFields(collection: IAssistantCollectionContext, record: any, changes: Record<string, any>): void {
    const fields = Array.isArray(collection?.raw?.fields) ? collection.raw.fields : [];
    const names = fields.map((field: any) => String(field?.name || '').trim()).filter(Boolean);
    if (!names.length) return;
    for (const key of Object.keys(changes)) {
      const root = String(PathObjectHelpers.parsePathSegments(key)[0] ?? '');
      if (names.includes(root) || Object.hasOwn(record, root)) continue;
      throw new Error(`"${root}" is not a field of these records. Their fields are: ${names.join(', ')}.`);
    }
  }

  static filterContentPayloadByCollectionFields(
    collection: IAssistantCollectionContext,
    payload: Record<string, any>,
  ): Record<string, any> {
    const source = payload && typeof payload === 'object' ? payload : {};
    const fields = Array.isArray((collection as any)?.raw?.fields) ? (collection as any).raw.fields : [];
    const allowed = new Set(fields.map((field: any) => String(field?.name || '').trim()).filter(Boolean));
    if (!allowed.size) return source;
    const filtered: Record<string, any> = {};
    for (const [key, value] of Object.entries(source)) {
      const k = String(key || '').trim();
      if (k && allowed.has(k)) filtered[k] = value;
    }
    return filtered;
  }
}
