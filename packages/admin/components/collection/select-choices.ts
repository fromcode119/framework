/**
 * The choices a select that holds several of them has stored. Kept as a list, a JSON list or comma-separated
 * text, depending on who wrote it; read alike everywhere, so no screen prints the stored text ("refund,cashOut"
 * or `["refund","cashOut"]`) instead of the choices.
 */
export class SelectChoices {
  /** Whether the field holds several choices rather than one. */
  static isMany(field: any): boolean {
    return Boolean(field?.hasMany || field?.admin?.multiple || field?.multiple);
  }

  static of(value: unknown): unknown[] {
    if (Array.isArray(value)) return value;
    if (typeof value !== 'string' || !value.trim()) return [];
    const trimmed = value.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // Not a JSON list: read it as comma-separated text below.
      }
    }
    return trimmed.split(',').map((entry) => entry.trim()).filter(Boolean);
  }
}
