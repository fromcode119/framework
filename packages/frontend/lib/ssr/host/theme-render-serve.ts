import { DocumentRenderTiming, IDocumentPlan, IThemeRenderRequest, ThemeSsrGeneration } from '@fromcode119/document-plan';
import { chmodSync, rmSync } from 'node:fs';
import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { StorefrontDocumentPlan } from '@/lib/document/storefront-document-plan';
import { ThemeRenderGuestMemory } from '@/lib/ssr/host/theme-render-guest-memory';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';
import { ThemeWorldBuilder } from '@/lib/ssr/theme-world-builder';
import { ThemeWorldRenderer } from '@/lib/ssr/theme-world-renderer';
import { IThemeRenderServeDirs } from '@/lib/ssr/host/interfaces/theme-render-serve-dirs.interface';
import { IThemeSsrMarkupParts } from '@/lib/ssr/interfaces/theme-ssr-markup-parts.interface';
import { IThemeWorld } from '@/lib/ssr/interfaces/theme-world.interface';

/**
 * A Node render host the native front starts when a page needs Node: a site set to the Node renderer, a program
 * with parts the native renderer cannot run, or a native render that failed. It answers on a unix socket the way a
 * native program guest does (`template-renderer serve`), so the front talks to both alike:
 *
 *   GET  /health               ready
 *   PUT  /shared/<name>        a large argument kept by name (the config, the dictionaries, the provisions)
 *   POST /logic/page           the theme's markup parts for a render request, from a Node world
 *   POST /logic/document       the document's HTML for a plan and those parts (`StorefrontDocumentPlan.assemble`)
 *   POST /logic/probe          what each plugin provides, measured as a Node render host measures it
 *
 * A call is `{ args: [argument], now, shared: [{ arg, key, name }] }`; a part named but not kept here answers 409.
 * The world is built by the first page, from the generation its config names, exactly as `ThemeRenderGuest` builds
 * it, so the page is the one a Node storefront draws. The process has an empty environment: the directories come as
 * arguments.
 */
export class ThemeRenderServe {
  private world: IThemeWorld | null = null;
  private generation: ThemeSsrGeneration | null = null;
  private booting: Promise<void> | null = null;
  private readonly shared = new Map<string, unknown>();
  private readonly memory = new ThemeRenderGuestMemory();

  constructor(dirs: IThemeRenderServeDirs) {
    process.env.THEMES_DIR = dirs.themesDir;
    process.env.PLUGINS_DIR = dirs.pluginsDir;
    process.chdir(dirs.frontendDir);
  }

  /** Listens on the unix socket at `socket`, opened to `mode` so the front (another user) can connect. */
  listen(socket: string, mode: number): Promise<void> {
    rmSync(socket, { force: true });
    const server = createServer((request, response) => void this.handle(request, response));
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(socket, () => {
        chmodSync(socket, mode);
        resolve();
      });
    });
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      const path = request.url ?? '/';
      if (request.method === 'GET' && path === '/health') return ThemeRenderServe.send(response, 200, 'ok');
      const body = await ThemeRenderServe.read(request);
      if (request.method === 'PUT' && path.startsWith('/shared/')) {
        this.shared.set(decodeURIComponent(path.slice('/shared/'.length)), JSON.parse(body));
        return ThemeRenderServe.send(response, 204, '');
      }
      if (request.method === 'POST' && path.startsWith('/logic/')) {
        const call = JSON.parse(body) as { args: Record<string, unknown>[]; shared?: { arg: number; key: string; name: string }[] };
        const argument = { ...(call.args?.[0] ?? {}) };
        for (const part of call.shared ?? []) {
          if (!this.shared.has(part.name)) return ThemeRenderServe.send(response, 409, `no shared part ${part.name}`);
          argument[part.key] = this.shared.get(part.name);
        }
        const answer = await this.logic(path.slice('/logic/'.length), argument);
        return ThemeRenderServe.send(response, 200, typeof answer === 'string' ? answer : JSON.stringify(answer ?? null));
      }
      return ThemeRenderServe.send(response, 404, 'not found');
    } catch (error) {
      return ThemeRenderServe.send(response, 500, error instanceof Error ? error.stack || error.message : String(error));
    }
  }

  private async logic(route: string, argument: Record<string, unknown>): Promise<unknown> {
    switch (route) {
      case 'page': return this.page(argument as unknown as IThemeRenderRequest);
      case 'document': return this.document(argument as { plan: IDocumentPlan; markup: IThemeSsrMarkupParts | null; translations?: Record<string, unknown> });
      case 'probe': return this.probe(argument as unknown as IThemeRenderRequest);
      default: throw new Error(`render-serve: no logic "${route}"`);
    }
  }

  private async page(request: IThemeRenderRequest): Promise<IThemeSsrMarkupParts | null> {
    await this.boot(request);
    if (!this.world || !this.generation) return null;
    const { provisions: _provisions, ...rest } = request;
    void _provisions;
    const markup = await ThemeWorldRenderer.renderOnDemand({ ...this.world, signature: this.generation.signature, themeSlug: this.generation.themeSlug, ...rest });
    this.memory.afterRender();
    return markup ? markup.toParts() : null;
  }

  /** The one world of this process, built by the first page; a theme that registers nothing leaves none (no markup). */
  private boot(request: IThemeRenderRequest): Promise<void> {
    this.booting ||= (async () => {
      this.generation = ThemeSsrGeneration.from(request.config);
      this.world = this.generation.themeSlug ? await ThemeWorldBuilder.build(this.generation, '', request.provisions ?? null) : null;
      this.memory.afterBoot();
    })();
    return this.booting;
  }

  private document(request: { plan: IDocumentPlan; markup: IThemeSsrMarkupParts | null; translations?: Record<string, unknown> }): string {
    const plan = request.translations ? { ...request.plan, translations: request.translations } : request.plan;
    return StorefrontDocumentPlan.assemble(plan, request.markup ? ThemeSsrMarkup.fromParts(request.markup) : null, new DocumentRenderTiming());
  }

  private probe(request: IThemeRenderRequest): Promise<unknown> {
    const generation = ThemeSsrGeneration.from(request.config);
    return generation.themeSlug ? ThemeWorldBuilder.probe(generation, '') : Promise.resolve(null);
  }

  private static read(request: IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      request.on('error', reject);
    });
  }

  private static send(response: ServerResponse, status: number, body: string): void {
    response.writeHead(status, { 'content-type': status === 200 ? 'application/json' : 'text/plain; charset=utf-8', 'content-length': Buffer.byteLength(body) });
    response.end(body);
  }
}
