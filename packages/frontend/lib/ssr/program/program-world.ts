import * as React from 'react';
import { renderToString } from 'react-dom/server';
import * as FrameworkReact from '@fromcode119/react';
import * as FrameworkCore from '@fromcode119/core/client';
import { ThemeSsrRuntime } from '@/lib/ssr/theme-ssr-runtime';
import { ThemeServerRegistry } from '@/lib/ssr/theme-server-registry';
import { ServerApiBridge } from '@/lib/ssr/server-api-bridge';
import { ThemeWorldRenderer } from '@/lib/ssr/theme-world-renderer';
import { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';
import { IProgramWorldImports } from '@/lib/ssr/program/interfaces/program-world-imports.interface';

/**
 * One generation's world as the native renderer runs it: the same steps `ThemeWorldBuilder` takes in a Node
 * world and `ThemeWorldRenderer` takes for each page, so the page is the same, byte for byte.
 *
 * This file is not run by Node. It is translated, once per framework build, into the native renderer's
 * prelude (`packages/frontend/lyite/`), and each generation's program calls `render` with its own bundles.
 * The world is built by the first render and kept, as in a Node render host.
 */
export class ProgramWorld {
  private static runtime: ThemeSsrRuntime | null = null;
  private static signature = '';
  private static themeSlug = '';

  static async render(request: IThemeRenderRequest, imports: IProgramWorldImports): Promise<unknown> {
    if (!ProgramWorld.runtime) await ProgramWorld.boot(request.config, imports);
    const markup = ThemeWorldRenderer.render({
      runtime: ProgramWorld.runtime!,
      signature: ProgramWorld.signature,
      themeSlug: ProgramWorld.themeSlug,
      ...request,
    });
    return markup ? markup.toParts() : null;
  }

  private static async boot(config: Record<string, unknown>, imports: IProgramWorldImports): Promise<void> {
    const runtime = ThemeSsrRuntime.of(React, (element) => renderToString(element as React.ReactNode),FrameworkReact, FrameworkCore);
    ThemeServerRegistry.install(runtime.contextBridge, new ServerApiBridge(''));
    const { themeSlug, signature, pluginSlugs } = ProgramWorld.generationOf(config);
    const state = ThemeServerRegistry.beginGeneration();
    await imports.theme();
    if (!state.payloadFor(themeSlug)) throw new Error(`theme ${themeSlug} registered no layouts`);
    // One after another, in the order the generation lists them, so registration order is the same each time.
    for (const [slug, plugin] of Object.entries(imports.plugins)) {
      if (pluginSlugs.has(slug)) await plugin.load();
    }
    await state.warmOverrides((component: unknown) => runtime.wrapOverride(component));
    ThemeServerRegistry.publishGeneration(signature, state);
    ProgramWorld.runtime = runtime;
    ProgramWorld.signature = signature;
    ProgramWorld.themeSlug = themeSlug;
  }

  /** The generation the config names, as `ThemeSsrGeneration` reads it, without reading any file. */
  private static generationOf(config: Record<string, unknown>): { themeSlug: string; signature: string; pluginSlugs: Set<string> } {
    const theme = (config.activeTheme ?? {}) as { slug?: unknown; version?: unknown };
    const themeSlug = String(theme.slug || '').trim();
    const plugins = (Array.isArray(config.plugins) ? config.plugins : [])
      .map((p: { slug?: unknown; version?: unknown }) => ({ slug: String(p?.slug || '').trim(), version: String(p?.version || '').trim() }))
      .filter((p) => Boolean(p.slug))
      .sort((a, b) => a.slug.localeCompare(b.slug));
    const signature = [`theme:${themeSlug}@${String(theme.version || '').trim()}`, ...plugins.map((p) => `plugin:${p.slug}@${p.version}`)].join('|');
    return { themeSlug, signature, pluginSlugs: new Set(plugins.map((p) => p.slug)) };
  }
}
