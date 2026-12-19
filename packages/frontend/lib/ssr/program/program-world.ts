import { ThemeSsrRuntime, IThemeRenderRequest, IPluginProvisions } from '@fromcode119/document-plan';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import * as FrameworkReact from '@fromcode119/react';
import { FrameworkLocalePacks } from '@fromcode119/react/i18n/framework-locale-packs';
import * as FrameworkCore from '@fromcode119/core/client';
import { ThemeServerRegistry } from '@/lib/ssr/theme-server-registry';
import { ServerApiBridge } from '@/lib/ssr/server-api-bridge';
import { ThemeWorldRenderer } from '@/lib/ssr/theme-world-renderer';
import { ThemeWorldPlugins } from '@/lib/ssr/theme-world-plugins';
import { ThemeWorldProbe } from '@/lib/ssr/theme-world-probe';
import { IProgramWorldImports } from '@/lib/ssr/program/interfaces/program-world-imports.interface';

/**
 * One generation's world as the native renderer runs it: the same steps `ThemeWorldBuilder` takes in a Node
 * world and `ThemeWorldRenderer` takes for each page, so the page is the same, byte for byte.
 *
 * This file is not run by Node. It is translated, once per framework build, into the native renderer's
 * prelude (`packages/frontend/lyite/`), and each generation's program calls `render` with its own bundles.
 * The world is built once and kept, as in a Node render host: by the first render, or before it by `boot`, which the
 * native front asks while the page's data is still being fetched.
 *
 * What each plugin provides (`IPluginProvisions`) lets the world load a plugin only when a page needs it. A program
 * translated with that index carries it in its imports; one translated without it is told by the render request
 * (`provisions`), which the native front measured with `probe` in a guest of its own that ended after answering.
 */
export class ProgramWorld {
  private static runtime: ThemeSsrRuntime | null = null;
  private static building: Promise<void> | null = null;
  private static plugins: ThemeWorldPlugins | null = null;
  private static signature = '';
  private static themeSlug = '';

  static async render(request: IThemeRenderRequest, imports: IProgramWorldImports): Promise<unknown> {
    await ProgramWorld.boot(request, imports);
    const markup = await ThemeWorldRenderer.renderOnDemand({
      runtime: ProgramWorld.runtime!,
      plugins: ProgramWorld.plugins!,
      signature: ProgramWorld.signature,
      themeSlug: ProgramWorld.themeSlug,
      ...request,
    });
    return markup ? markup.toParts() : null;
  }

  /**
   * The world every page of the generation is drawn in, with no page drawn. Reads only the generation from `request`
   * (the theme and the plugins its config names, and what the plugins provide). A world that could not be built is
   * built again by the next call.
   */
  static async boot(request: Pick<IThemeRenderRequest, 'config' | 'provisions'>, imports: IProgramWorldImports): Promise<boolean> {
    if (!ProgramWorld.runtime) {
      ProgramWorld.building ??= ProgramWorld.build(request.config, { ...imports, provisions: imports.provisions ?? request.provisions ?? null });
      try {
        await ProgramWorld.building;
      } finally {
        ProgramWorld.building = null;
      }
    }
    return true;
  }

  /**
   * What each of the generation's plugins provides, measured as `ThemeWorldBuilder.probe` measures it. A bundle
   * registers only when it is first evaluated, so the program that answers this is not the one that renders.
   */
  static async probe(request: IThemeRenderRequest, imports: IProgramWorldImports): Promise<IPluginProvisions | null> {
    const runtime = ThemeSsrRuntime.of(React, (element) => renderToString(element as React.ReactNode), FrameworkReact, FrameworkCore);
    ThemeServerRegistry.install(runtime.contextBridge, new ServerApiBridge(''));
    const { themeSlug, pluginSlugs } = ProgramWorld.generationOf(request.config);
    const theme = ThemeServerRegistry.beginGeneration();
    await imports.theme();
    if (!theme.payloadFor(themeSlug)) {
      ThemeServerRegistry.discardGeneration(theme);
      return null;
    }
    const slugs = Object.keys(imports.plugins).filter((slug) => pluginSlugs.has(slug));
    return ThemeWorldProbe.measure(runtime, slugs, (slug) => imports.plugins[slug].load().then(() => true, () => false));
  }

  private static async build(config: Record<string, unknown>, imports: IProgramWorldImports): Promise<void> {
    // Every language of the framework's own copy: the barrel carries English only (the browser runtime ships it).
    FrameworkLocalePacks.register();
    const runtime = ThemeSsrRuntime.of(React, (element) => renderToString(element as React.ReactNode),FrameworkReact, FrameworkCore);
    ThemeServerRegistry.install(runtime.contextBridge, new ServerApiBridge(''));
    const { themeSlug, signature, pluginSlugs } = ProgramWorld.generationOf(config);
    const state = ThemeServerRegistry.beginGeneration();
    await imports.theme();
    if (!state.payloadFor(themeSlug)) throw new Error(`theme ${themeSlug} registered no layouts`);
    // One after another, in the order the generation lists them, so each registration is placed by its plugin's
    // rank; the plugins a page needs later load then, into the same places (`ThemeWorldPlugins`).
    const wrap = (component: unknown) => runtime.wrapOverride(component);
    const plugins = new ThemeWorldPlugins(
      signature,
      Object.keys(imports.plugins).filter((slug) => pluginSlugs.has(slug)),
      imports.provisions ?? null,
      (slug) => imports.plugins[slug].load(),
      wrap,
    );
    await plugins.boot(state);
    await state.warmOverrides(wrap);
    ProgramWorld.plugins = plugins;
    ThemeServerRegistry.publishGeneration(signature, state);
    ProgramWorld.runtime = runtime;
    ProgramWorld.signature = signature;
    ProgramWorld.themeSlug = themeSlug;
  }

  /**
   * Runs what every world's first render runs before it loads a bundle (the runtime, the registry, reading and ordering
   * the generation `request` names, a generation of its own), with nothing loaded, in the parent program guests are
   * made from, so each guest shares what it made instead of making it again. The generation is discarded and a guest's
   * world installs its own registry when it boots, so nothing here reaches a page.
   */
  static async warm(request: IThemeRenderRequest): Promise<boolean> {
    await ProgramWorld.probe(request, { theme: async () => undefined, plugins: {}, provisions: null });
    return true;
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
