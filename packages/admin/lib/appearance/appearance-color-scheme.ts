/**
 * The colour scheme the active appearance holds the admin to, when it declares one
 * (`IAdminAppearanceManifest.colorScheme`). An appearance drawn for one scheme only would otherwise
 * show its own pages in that scheme and the admin's pages around them (loading, a blocked route) in
 * the visitor's light/dark choice. Set by the runtime provider when the active appearance changes;
 * the theme provider applies it over the visitor's choice without changing that choice.
 */
export class AppearanceColorScheme {
  private static forcedScheme: string | null = null;
  private static readonly listeners = new Set<() => void>();

  static get forced(): string | null {
    return AppearanceColorScheme.forcedScheme;
  }

  static force(scheme: string | null | undefined): void {
    const next = scheme || null;
    if (next === AppearanceColorScheme.forcedScheme) return;
    AppearanceColorScheme.forcedScheme = next;
    AppearanceColorScheme.listeners.forEach((listener) => listener());
  }

  static subscribe(listener: () => void): () => void {
    AppearanceColorScheme.listeners.add(listener);
    return () => AppearanceColorScheme.listeners.delete(listener);
  }
}
