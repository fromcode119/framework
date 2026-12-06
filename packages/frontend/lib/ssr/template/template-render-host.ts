import { existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { GuestOutputStream, GuestProcessLaunchers } from '@fromcode119/core/process';
import type { IGuestProcessHandle } from '@fromcode119/core/process';
import { ThemeRenderIdentities } from '@/lib/ssr/host/theme-render-identities';
import type { ThemeRenderSettings } from '@/lib/ssr/host/theme-render-settings';
import type { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import type { ITemplateRenderReport } from '@/lib/ssr/template/interfaces/template-render-report.interface';
import type { ISharedTemplateValue } from '@/lib/ssr/template/interfaces/shared-template-value.interface';

/**
 * One generation's templates served by the template renderer, a native program run as a guest of its own
 * user — the template twin of `ThemeRenderHost`, without a JavaScript runtime in the process.
 *
 * It reads the theme's `ui-templates/` as its root and each active plugin's `ui-templates/` under
 * `plugins/<slug>/`, and answers on a socket in its own directory, which only this process can reach.
 */
export class TemplateRenderHost {
  /** The program, shipped with the storefront build. Absent: templates are not rendered here. */
  static readonly PROGRAM = path.join('dist-host', 'template-renderer');
  static readonly TEMPLATES_DIR = 'ui-templates';
  static readonly ENTRY = 'page.html';
  private static readonly SOCKET = 'render.sock';
  private static readonly SOCKET_MODE = '666';
  private static readonly READY_TIMEOUT_MS = 5_000;

  private guest: IGuestProcessHandle | null = null;
  private socket = '';
  private alive = false;
  private launched = false;
  /** Shared values this process already holds. */
  private readonly stored = new Set<string>();
  private markExited: () => void = () => {};
  /** Settles once the process is gone (or was never started), so its uid may go to another host. */
  readonly exited = new Promise<void>((resolve) => {
    this.markExited = resolve;
  });

  constructor(readonly generation: ThemeSsrGeneration, private readonly settings: ThemeRenderSettings, private readonly frontendDir: string) {}

  static available(frontendDir: string): boolean {
    return existsSync(path.join(frontendDir, TemplateRenderHost.PROGRAM));
  }

  /** Whether the active theme ships templates for its page. */
  static themeHasTemplates(themesDir: string, themeSlug: string): boolean {
    return Boolean(themesDir && themeSlug) && existsSync(path.join(themesDir, themeSlug, TemplateRenderHost.TEMPLATES_DIR, TemplateRenderHost.ENTRY));
  }

  /** The template names active plugins ship for a storefront slot: `plugins/<slug>/slots/<slot>.html`. */
  static slotTemplates(generation: ThemeSsrGeneration, pluginsDir: string, slot: string): string[] {
    const file = path.join('slots', `${slot}.html`);
    return [...generation.pluginSlugs]
      .filter((slug) => existsSync(path.join(pluginsDir, slug, TemplateRenderHost.TEMPLATES_DIR, file)))
      .map((slug) => `plugins/${slug}/slots/${slot}.html`);
  }

  get isAlive(): boolean {
    return this.alive;
  }

  async start(themesDir: string, pluginsDir: string): Promise<boolean> {
    const mounts: string[] = [];
    for (const slug of this.generation.pluginSlugs) {
      const dir = path.join(pluginsDir, slug, TemplateRenderHost.TEMPLATES_DIR);
      if (existsSync(dir)) mounts.push('--mount', `plugins/${slug}=${dir}`);
    }
    const uid = ThemeRenderIdentities.uidFor(`template:${this.generation.signature}`);
    const label = `template-host:${this.generation.themeSlug}`;
    const guest = await GuestProcessLaunchers.current().launchNative({
      id: `template-${this.generation.token}`,
      executable: path.join(this.frontendDir, TemplateRenderHost.PROGRAM),
      args: [
        'serve', path.join(themesDir, this.generation.themeSlug, TemplateRenderHost.TEMPLATES_DIR), ...mounts,
        '--listen', `unix:{socketDir}/${TemplateRenderHost.SOCKET}`,
        // The renderer runs as its own user and the app connects as another: the socket must take a
        // connection from any user who can reach it, and only the app can enter its directory (0710).
        '--socket-mode', TemplateRenderHost.SOCKET_MODE,
        '--timeout', String(Math.max(1, this.settings.timeoutMs / 1000)),
      ],
      cwd: this.frontendDir,
      identity: { uid, gid: uid },
      writableDirs: [],
    });
    this.guest = guest;
    this.launched = true;
    this.socket = path.join(guest.socketDir, TemplateRenderHost.SOCKET);
    guest.onOutput((stream, line) => (stream === GuestOutputStream.STDERR ? console.warn(`[${label}] ${line}`) : console.info(`[${label}] ${line}`)));
    let gone = false;
    guest.onExit((code, signal) => {
      gone = true;
      this.markExited();
      if (this.guest !== guest) return;
      this.alive = false;
      console.warn(`[${label}] process ${guest.pid} exited (${signal ?? code}); the next request starts a new one.`);
    });
    const deadline = Date.now() + TemplateRenderHost.READY_TIMEOUT_MS;
    // A renderer that exits while starting (a template that does not compile) ends the wait at once.
    while (Date.now() < deadline && !gone) {
      if (await this.call('GET', '/health', null, 500).then((answer) => TemplateRenderHost.answersAs(answer, guest.pid), () => false)) {
        this.alive = true;
        console.info(`[${label}] process ${guest.pid} serves ${this.generation.signature}`);
        return true;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    this.stop();
    return false;
  }

  /**
   * One page: its HTML and what it used, `'missing'` when a template the page needs does not exist (the
   * page then renders through the Node world), or null when the renderer failed.
   */
  async render(data: Record<string, unknown>, shared: Record<string, ISharedTemplateValue> = {}): Promise<ITemplateRenderReport | 'missing' | null> {
    if (!this.alive) return null;
    const names = Object.fromEntries(Object.entries(shared).map(([key, value]) => [key, value.name]));
    const body = JSON.stringify({ template: TemplateRenderHost.ENTRY, data, shared: names, report: true, track: ['t'] });
    try {
      await this.store(Object.values(shared).filter((value) => !this.stored.has(value.name)));
      let answer = await this.call('POST', '/render', body, this.settings.timeoutMs);
      // The renderer keeps a bounded number of values; one it let go of is sent again, once.
      if (answer.status === 409) {
        Object.values(shared).forEach((value) => this.stored.delete(value.name));
        await this.store(Object.values(shared));
        answer = await this.call('POST', '/render', body, this.settings.timeoutMs);
      }
      if (answer.status === 404) return 'missing';
      if (answer.status !== 200) {
        console.warn(`[template-host:${this.generation.themeSlug}] render failed (${answer.status}): ${answer.body.slice(0, 300)}`);
        return null;
      }
      return JSON.parse(answer.body) as ITemplateRenderReport;
    } catch (error) {
      console.warn(`[template-host:${this.generation.themeSlug}] render failed: ${error instanceof Error ? error.message : String(error)}`);
      this.stop();
      return null;
    }
  }

  /** Sends values the renderer keeps between renders; each name is sent once while this process lives. */
  private async store(values: ISharedTemplateValue[]): Promise<void> {
    for (const value of values) {
      const answer = await this.call('PUT', `/shared/${encodeURIComponent(value.name)}`, JSON.stringify(value.value ?? null), this.settings.timeoutMs);
      if (answer.status !== 204) throw new Error(`could not store ${value.name} (${answer.status}): ${answer.body.slice(0, 200)}`);
      this.stored.add(value.name);
    }
  }

  /**
   * Whether a health answer came from the process this host started. The socket path is the same for every
   * start of a generation, so an older process still on it could otherwise answer for the new one.
   */
  private static answersAs(answer: { status: number; body: string }, pid: number | null): boolean {
    if (answer.status !== 200) return false;
    try {
      return pid !== null && (JSON.parse(answer.body) as { pid?: unknown }).pid === pid;
    } catch {
      return false;
    }
  }

  stop(): void {
    this.alive = false;
    // Without a process there is nothing to wait for; with one, only its exit settles `exited`.
    if (!this.launched) this.markExited();
    this.guest?.kill('SIGKILL');
    this.guest = null;
  }

  private call(method: string, route: string, body: string | null, timeoutMs: number): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
      const request = http.request({ socketPath: this.socket, path: route, method, headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {} }, (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
        response.on('error', reject);
      });
      request.setTimeout(timeoutMs, () => request.destroy(new Error(`no answer in ${timeoutMs} ms`)));
      request.on('error', reject);
      request.end(body ?? undefined);
    });
  }
}
