/**
 * One value made fit to cross the process boundary: data goes as it is, a function goes as a callback the
 * other side may call, an Enum member goes as its value.
 */
export class PluginPortableValue {
  /** Own enumerable statics of a class — the repo models data shapes as classes (`static readonly slug = …`). */
  private static statics(value: (...args: unknown[]) => unknown): Record<string, unknown> | null {
    const keys = Object.getOwnPropertyNames(value).filter((key) => !['length', 'name', 'prototype', 'caller', 'arguments'].includes(key));
    if (keys.length === 0) return null;
    const out: Record<string, unknown> = {};
    for (const key of keys) out[key] = (value as unknown as Record<string, unknown>)[key];
    return out;
  }

  /**
   * A member of a reactor Enum, however many facts it carries beside its value (a label, "is final", …): it
   * writes itself as that value. Counting its fields instead sent a member with three of them as an object,
   * which was then stored in the column and matched no filter. Asked by behaviour, not by `instanceof`: a
   * plugin's bundle may hold its own copy of the class.
   */
  private static isEnumMember(value: object): boolean {
    const member = value as { value?: unknown; toJSON?: unknown };
    if (typeof member.value !== 'string' || !member.constructor || member.constructor === Object) return false;
    if (typeof member.toJSON === 'function') return member.toJSON() === member.value;
    return Object.keys(member).length <= 2;
  }

  static of(value: unknown, depth: number, at: string, dropped: string[], keep: ((handler: (...args: any[]) => unknown) => string) | null): unknown {
    if (typeof value === 'function') {
      // A class carrying static fields IS data (a collection definition); a bare function is not.
      const statics = PluginPortableValue.statics(value as (...args: unknown[]) => unknown);
      if (statics) return PluginPortableValue.of(statics, depth, at, dropped, keep);
      if (keep) return { $fcCallback: keep(value as (...args: any[]) => unknown) };
      dropped.push(at);
      return undefined;
    }
    if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack };
    if (depth > 8 || value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((entry, index) => PluginPortableValue.of(entry, depth + 1, `${at}[${index}]`, dropped, keep));
    if (Buffer.isBuffer(value) || value instanceof Date || value instanceof Map || value instanceof Set) return value;
    // A reactor Enum crosses as its value; the host revives it where the contract expects one.
    if (PluginPortableValue.isEnumMember(value)) return (value as { value: string }).value;
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (typeof entry === 'function' && !keep) { dropped.push(`${at}.${key}`); continue; }
      out[key] = PluginPortableValue.of(entry, depth + 1, `${at}.${key}`, dropped, keep);
    }
    return out;
  }
}
