import { ICollectionPublicContentSource } from '@core/collections/interfaces/collection-public-content-source.interface';
import { ICollectionPublicPage } from '@core/collections/interfaces/collection-public-page.interface';
import { Logger } from '@core/logging';
import { PluginsFacade } from '@core/plugin/plugins-facade';

/**
 * The pages behind every `publicContent` declaration, as title, address and kind. Any visitor can open
 * them, so reading them asks for no right to call other plugins: a caller gets these three values and
 * never the record.
 */
export class PublicPagesReader {
  private static readonly LIMIT = 500;

  constructor(private readonly plugins: PluginsFacade, private readonly logger: Logger) {}

  async read(sources: ICollectionPublicContentSource[]): Promise<ICollectionPublicPage[]> {
    const lists = await Promise.all(sources.filter((source) => source.list).map((source) => this.of(source)));
    return [...new Map(lists.flat().map((page) => [page.path, page])).values()];
  }

  private async of(source: ICollectionPublicContentSource): Promise<ICollectionPublicPage[]> {
    const owner = this.plugins.get<Record<string, (input: { limit: number }) => Promise<Array<Record<string, unknown>>>>>(source.namespace, source.plugin);
    if (!owner) return [];
    try {
      const rows = (await owner[source.list]({ limit: PublicPagesReader.LIMIT })) ?? [];
      return rows.filter((row) => row.path).map((row) => ({ title: String(row.title || row.name || row.path), path: String(row.path), kind: source.label }));
    } catch (error) {
      this.logger.warn(`The public pages of "${source.slug}" could not be listed: ${(error as Error).message}`);
      return [];
    }
  }
}
