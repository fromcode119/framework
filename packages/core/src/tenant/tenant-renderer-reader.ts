import { SystemConstants } from '@core/constants/system.constants';

/**
 * Which renderer draws each site's pages on the server: the site's own `ssr_renderer` row, read inside the site's
 * scope (row-level security hides it from any other), or the setting's declared default when the site saved none
 * or saved a value nobody recognises. The storefront's `ProgramRenderMode` reads the same value off a page's config.
 */
export class TenantRendererReader {
  private static readonly TABLE = SystemConstants.TABLE.META;
  private static readonly KNOWN = new Set<string>([SystemConstants.SSR_RENDERER_NODE, SystemConstants.SSR_RENDERER_COMPARE, SystemConstants.SSR_RENDERER_NATIVE]);

  constructor(
    /** The raw database manager: `withTenant`, `findOne`. */
    private readonly db: any,
  ) {}

  /** Site id → renderer, for each of `siteIds`. */
  async read(siteIds: readonly string[]): Promise<Record<string, string>> {
    const renderers: Record<string, string> = {};
    for (const siteId of siteIds) {
      let saved = '';
      await this.db.withTenant(siteId, async () => {
        const row = await this.db.findOne(TenantRendererReader.TABLE, { key: SystemConstants.META_KEY.SSR_RENDERER, tenant_id: siteId });
        saved = String(row?.value ?? '').trim();
      });
      renderers[siteId] = TenantRendererReader.KNOWN.has(saved) ? saved : SystemConstants.SSR_RENDERER_DEFAULT;
    }
    return renderers;
  }
}
