/**
 * The words the email screens show for what the log stores as keys: each sending extension's name
 * (as the plugin list words it) and each opt-out stream's label, translated. A key nothing names any more (the
 * extension was removed) is simply absent, and the screen shows the stored key.
 */
export class EmailNamesService {
  constructor(
    private readonly manager: any,
    private readonly translate: (key: string, fallback: string) => string,
  ) {}

  /**
   * A stream's label is translated here when its sender's dictionary has it; the platform's own alert
   * streams are worded in the console's dictionary, so their entry carries the key for the console.
   */
  read(): { senders: Record<string, string>; categories: Record<string, { label: string; labelKey: string }> } {
    const plugins: any[] = this.manager.getPlugins?.() ?? [];
    const senders = Object.fromEntries(plugins
      .filter((plugin) => plugin?.manifest?.slug && plugin?.manifest?.name)
      .map((plugin) => [String(plugin.manifest.slug), this.translate(`${plugin.manifest.slug}.admin.label`, String(plugin.manifest.name))]));
    const streams: any[] = this.manager.emailCategories?.list() ?? [];
    const categories = Object.fromEntries(streams
      .filter((stream) => stream?.key)
      .map((stream) => [String(stream.key), { label: this.translate(String(stream.labelKey || ''), ''), labelKey: String(stream.labelKey || '') }]));
    return { senders, categories };
  }
}
