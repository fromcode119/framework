import { SystemConstants } from '@fromcode119/core/client';

/**
 * Which renderer draws this site's pages on the server, as the site's `ssr_renderer` setting says
 * (Settings → General → Server rendering). An absent or unrecognised value is the setting's declared default, `SystemConstants.SSR_RENDERER_DEFAULT`.
 */
export class ProgramRenderMode {
  private static readonly KNOWN = new Set<string>([SystemConstants.SSR_RENDERER_NODE, SystemConstants.SSR_RENDERER_COMPARE, SystemConstants.SSR_RENDERER_NATIVE]);

  static of(config: Record<string, unknown>): string {
    const publicSettings = (config.publicSettings ?? {}) as Record<string, unknown>;
    const value = String(publicSettings[SystemConstants.META_KEY.SSR_RENDERER] ?? '').trim();
    return ProgramRenderMode.KNOWN.has(value) ? value : SystemConstants.SSR_RENDERER_DEFAULT;
  }
}
