import { ThemeRenderIdentities, ThemeRenderLimits, ThemeRenderSettings, IThemeRenderRequest, IPluginProvisions, NativeRenderSocket, ThemeSsrGeneration, TemplateRenderHost, ProgramTranslation, ProgramTranslator } from '@fromcode119/document-plan';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { GuestOutputStream, GuestProcessLaunchers } from '@fromcode119/core/process';
import { IGuestProcessHandle } from '@fromcode119/core/process';
import { IThemeSsrMarkupParts } from '@/lib/ssr/interfaces/theme-ssr-markup-parts.interface';
import { ProgramKeptArguments } from '@/lib/ssr/program/program-kept-arguments';

/**
 * One generation's translated program served by the native renderer (the same program the template host
 * runs), as a guest of its own user, with no JavaScript runtime in the process.
 *
 * It answers on a socket in its own directory, which only this process can reach. Every render sends the
 * request without its large, rarely changing parts, which the renderer keeps by name (`ProgramKeptArguments`);
 * the program keeps its world between renders, as a Node render host does.
 */
export class ProgramRenderHost {
  private static readonly SOCKET = 'render.sock';
  private static readonly SOCKET_MODE = '666';
  private static readonly READY_TIMEOUT_MS = 10_000;
  private static readonly ENTRY = 'page';
  /**
   * What each plugin provides, kept beside a program the native front translated without that index (it measured it
   * with the program's `probe`); sent with every render, as the front sends it, so the program boots the same world.
   */
  private static readonly PROVISIONS = 'provisions.json';
  private provisions: IPluginProvisions | null | undefined = undefined;

  private guest: IGuestProcessHandle | null = null;
  private socket = '';
  private kept: ProgramKeptArguments | null = null;
  private alive = false;
  private launched = false;
  private markExited: () => void = () => {};
  /** Settles once the process is gone (or was never started), so its uid may go to another host. */
  readonly exited = new Promise<void>((resolve) => {
    this.markExited = resolve;
  });

  constructor(readonly generation: ThemeSsrGeneration, private readonly settings: ThemeRenderSettings, private readonly frontendDir: string) {}

  /** Whether this deployment shipped the renderer, the translator and the prelude. */
  static available(frontendDir: string): boolean {
    return existsSync(path.join(frontendDir, TemplateRenderHost.PROGRAM)) && ProgramTranslation.available(frontendDir);
  }

  get isAlive(): boolean {
    return this.alive;
  }

  async start(program: string): Promise<boolean> {
    this.provisions = ProgramRenderHost.keptProvisions(path.dirname(program));
    const uid = ThemeRenderIdentities.uidFor(`program:${this.generation.signature}`);
    const label = `program-host:${this.generation.themeSlug}`;
    const guest = await GuestProcessLaunchers.current().launchNative({
      id: `program-${this.generation.token}`,
      executable: path.join(this.frontendDir, TemplateRenderHost.PROGRAM),
      args: [
        // No templates: only the program is served.
        'serve', '{hostDir}/no-templates',
        '--program', `{hostDir}/${path.basename(program)}`,
        '--listen', `unix:{socketDir}/${ProgramRenderHost.SOCKET}`,
        // The renderer runs as its own user and the app connects as another: the socket must take a
        // connection from any user who can reach it, and only the app can enter its directory (0710).
        '--socket-mode', ProgramRenderHost.SOCKET_MODE,
        '--timeout', String(Math.max(1, this.settings.timeoutMs / 1000)),
      ],
      // The program, its index and its data, copied into this guest's own directory: only its group can enter it, so another
      // site's guest cannot read them (a world-readable path in /tmp would be readable by every guest that guessed it).
      files: readdirSync(path.dirname(program)).filter((name) => ProgramTranslator.isProgramFile(name)).map((name) => ({ from: path.join(path.dirname(program), name), name })),
      cwd: this.frontendDir,
      identity: { uid, gid: uid },
      writableDirs: [],
      resourceLimits: ThemeRenderLimits.forNative(this.settings),
    });
    this.guest = guest;
    this.launched = true;
    this.socket = path.join(guest.socketDir, ProgramRenderHost.SOCKET);
    this.kept = new ProgramKeptArguments(this.socket, this.settings.timeoutMs);
    guest.onOutput((stream, line) => (stream === GuestOutputStream.STDERR ? console.warn(`[${label}] ${line}`) : console.info(`[${label}] ${line}`)));
    let gone = false;
    guest.onExit((code, signal) => {
      gone = true;
      this.markExited();
      if (this.guest !== guest) return;
      this.alive = false;
      console.warn(`[${label}] process ${guest.pid} exited (${signal ?? code}); the next request starts a new one.`);
    });
    const deadline = Date.now() + ProgramRenderHost.READY_TIMEOUT_MS;
    while (Date.now() < deadline && !gone) {
      const answer = await NativeRenderSocket.request(this.socket, 'GET', '/health', null, 500).catch(() => null);
      if (answer && NativeRenderSocket.answersAs(answer, guest.pid)) {
        this.alive = true;
        console.info(`[${label}] process ${guest.pid} serves ${this.generation.signature}`);
        return true;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    this.stop();
    return false;
  }

  /** One page as the program renders it, or null when it could not: the page then renders in the Node world. */
  async render(request: IThemeRenderRequest): Promise<IThemeSsrMarkupParts | null> {
    if (!this.alive || !this.kept) return null;
    try {
      const sent = this.provisions === undefined || request.provisions !== undefined ? request : { ...request, provisions: this.provisions };
      const answer = await this.kept.render(`/logic/${ProgramRenderHost.ENTRY}`, sent, Date.now());
      if (answer.status !== 200) {
        console.warn(`[program-host:${this.generation.themeSlug}] render failed (${answer.status}): ${answer.body.slice(0, 300)}`);
        return null;
      }
      return JSON.parse(answer.body) as IThemeSsrMarkupParts | null;
    } catch (error) {
      console.warn(`[program-host:${this.generation.themeSlug}] render failed: ${error instanceof Error ? error.message : String(error)}`);
      this.stop();
      return null;
    }
  }

  /** The provisions the native front kept beside the program, or undefined when it kept none (the program carries its own). */
  private static keptProvisions(dir: string): IPluginProvisions | null | undefined {
    try {
      return JSON.parse(readFileSync(path.join(dir, ProgramRenderHost.PROVISIONS), 'utf8')) as IPluginProvisions | null;
    } catch {
      return undefined;
    }
  }

  stop(): void {
    this.alive = false;
    if (!this.launched) this.markExited();
    this.guest?.kill('SIGKILL');
    this.guest = null;
  }
}
