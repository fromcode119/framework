/** Reads a stored list of pictures: a JSON array, or a single value. Safe in the browser. */
export class SignupPageMediaList {
  static of(value: unknown): string[] {
    const text = String(value ?? '').trim();
    if (!text) return [];
    if (!text.startsWith('[')) return [text];
    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed.map((item) => String(item).trim()).filter(Boolean) : [];
    } catch {
      return [];
    }
  }
}
