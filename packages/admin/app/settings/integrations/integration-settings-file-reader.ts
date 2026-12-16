/** Takes a provider's field values out of the JSON file its dashboard hands out. */
export class IntegrationSettingsFileReader {
  /** Every declared value, or `null` when the text is not that file — a half-filled form would look done. */
  static read(text: string, paths: Record<string, string>): Record<string, string> | null {
    let document: unknown;
    try {
      document = JSON.parse(text);
    } catch {
      return null;
    }
    const entries = Object.entries(paths).map(([name, path]) => [name, IntegrationSettingsFileReader.at(document, path)]);
    return entries.length && entries.every(([, value]) => value) ? Object.fromEntries(entries) : null;
  }

  private static at(document: unknown, path: string): string {
    let value: any = document;
    for (const part of path.split('.')) value = value?.[part];
    return String(value ?? '').trim();
  }
}
