/**
 * The words the email screens show for what the log stores as keys: each sending extension's name
 * (its manifest name) and each opt-out stream's label, translated. A key nothing names any more (the
 * extension was removed) is simply absent, and the screen shows the stored key.
 */
export class EmailNamesService {
  constructor(
    private readonly manager: any,
    private readonly translate: (key: string, fallback: string) => string,
  ) {}

  read(): { senders: Record<string, string>; categories: Record<string, string> } {
    const plugins: any[] = this.manager.getPlugins?.() ?? [];
    const senders = Object.fromEntries(plugins
      .filter((plugin) => plugin?.manifest?.slug && plugin?.manifest?.name)
      .map((plugin) => [String(plugin.manifest.slug), String(plugin.manifest.name)]));
    const streams: any[] = this.manager.emailCategories?.list() ?? [];
    const categories = Object.fromEntries(streams
      .filter((stream) => stream?.key)
      .map((stream) => [String(stream.key), this.translate(String(stream.labelKey || ''), String(stream.key))]));
    return { senders, categories };
  }
}
