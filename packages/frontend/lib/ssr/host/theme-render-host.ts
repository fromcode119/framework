import { PayloadFingerprint, ThemeRenderLimits, ThemeRenderSettings, ThemeSsrBundles, ThemeSsrGeneration, IThemeRenderRequest, ThemeRenderIdentities, IPluginProvisions } from '@fromcode119/document-plan';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { SystemConstants } from '@fromcode119/core/client';
import { GuestOutputStream, GuestProcessLaunchers, PluginChannel } from '@fromcode119/core/process';
import { IGuestProcess } from '@fromcode119/core/process';
import { IThemeRenderBoot } from '@/lib/ssr/host/interfaces/theme-render-boot.interface';
import { IThemeRenderWireRequest } from '@/lib/ssr/host/interfaces/theme-render-wire-request.interface';
import { IThemeSsrMarkupParts } from '@/lib/ssr/interfaces/theme-ssr-markup-parts.interface';

/**
 * One server-render world in its own process (T5b).
 *
 * The process is started with an empty environment — the storefront's `INTERNAL_SERVICE_SECRET` is
 * not in it — a heap ceiling, and, where the deployment has a privileged spawner, as the theme user.
 * It builds exactly one generation at boot and renders pages for it on request; a theme that throws,
 * hangs or leaks takes this process down, the request that hit it gets `null` (the page renders
 * client-side, as every SSR failure always has), and the next request starts a fresh one.
 */
export class ThemeRenderHost {
  private static readonly BOOT_TIMEOUT_MS = 120_000;
  /** The longest a probe may take: the generation's translation waits for it. */
  private static readonly PROBE_TIMEOUT_MS = 15_000;
  /**
   * Keeps a resident process small. A small theme's process measured 41 MB private by default and 22 MB
   * with the first two: the young generation is capped at 1 MB (default 16) and V8 runs no background
   * threads, which a synchronous render never used. The heap ceiling is separate (`ssrRenderMemoryMb`).
   *
   * `--jitless` keeps compiled machine code out of the process: a real theme rendering pages sat at 90 MB
   * after 400 renders by default and at 70 MB with it, for about 5 ms more on an uncached page. And
   * `--expose-gc` lets the guest give its garbage back (`ThemeRenderGuestMemory`), which with a 1 MB young
   * generation would otherwise wait in the old generation until V8 chose to collect.
   */
  private static readonly LEAN_ARGS = ['--max-semi-space-size=1', '--single-threaded', '--jitless', '--expose-gc'];
  static readonly GUEST_MAIN = path.join('dist-host', 'theme-render-guest-main.cjs');

  private guest: IGuestProcess | null = null;
  private channel: PluginChannel | null = null;
  private alive = false;
  private inFlight = 0;
  private retiring = false;

  constructor(readonly generation: ThemeSsrGeneration, private readonly settings: ThemeRenderSettings, private readonly frontendDir: string) {}

  /** Whether this deployment shipped the guest bundle; without it worlds render in-process. */
  static available(frontendDir: string): boolean {
    return existsSync(path.join(frontendDir, ThemeRenderHost.GUEST_MAIN));
  }

  private stopped = false;

  get isAlive(): boolean {
    return this.alive && !!this.channel && !this.channel.isClosed;
  }

  /** Starts the process and has it build the world. False when the theme registered nothing (no SSR for it). */
  async start(boot: IThemeRenderBoot): Promise<boolean> {
    const launcher = GuestProcessLaunchers.current();
    const label = `render-host:${this.generation.themeSlug}`;
    const uid = ThemeRenderIdentities.uidFor(this.generation.signature);
    const identity = { uid, gid: uid };
    await this.launch(`theme-${this.generation.token}`, uid, label);
    const result = await this.channel!.request<{ ready: boolean }>('boot', this.own(boot), ThemeRenderHost.BOOT_TIMEOUT_MS);
    if (!result?.ready) {
      this.stop();
      return false;
    }
    this.alive = true;
    const who = launcher.isolatesIdentity ? `, uid ${identity.uid}` : '';
    console.info(`[${label}] process ${this.guest?.pid} serves ${this.generation.signature} (heap ${this.settings.memoryMb} MB, deadline ${this.settings.timeoutMs} ms${who})`);
    return true;
  }

  /**
   * What each of the generation's plugins provides (`ThemeWorldBuilder.probe`), from a process started for
   * this alone — as its own user, like any render host, since it runs every plugin's bundle — and stopped
   * once it answers, so the bundles it loaded are resident nowhere. Null when it could not answer.
   */
  async probe(boot: IThemeRenderBoot): Promise<IPluginProvisions | null> {
    const identity = `probe:${this.generation.signature}`;
    try {
      await this.launch(`probe-${this.generation.token}`, ThemeRenderIdentities.uidFor(identity), `render-probe:${this.generation.themeSlug}`);
      return await this.channel!.request<IPluginProvisions | null>('probe', this.own(boot), ThemeRenderHost.PROBE_TIMEOUT_MS);
    } finally {
      this.stop();
      ThemeRenderIdentities.release(identity);
    }
  }

  /** The boot message with the themes directory this process can read: a site's own theme is its copy. */
  private own(boot: IThemeRenderBoot): IThemeRenderBoot {
    return { ...boot, themesDir: this.generation.theme.themesDirFor(this.guest?.filesDir ?? '', boot.themesDir) };
  }

  private async launch(id: string, uid: number, label: string): Promise<void> {
    if (this.stopped) throw new Error('stopped before it started');
    const guest = await GuestProcessLaunchers.current().launch({
      id,
      entryPath: path.join(this.frontendDir, ThemeRenderHost.GUEST_MAIN),
      args: [],
      cwd: this.frontendDir,
      execArgv: [...ThemeRenderHost.LEAN_ARGS, `--max-old-space-size=${this.settings.memoryMb}`],
      identity: { uid, gid: uid },
      writableDirs: [],
      files: this.generation.theme.nodeFiles(ThemeSsrBundles.THEME_PARTS, path.resolve(this.frontendDir, '..', '..')),
      resourceLimits: ThemeRenderLimits.forNode(this.settings),
    });
    if (this.stopped) {
      guest.kill('SIGKILL');
      throw new Error('stopped while it started');
    }
    this.guest = guest;
    this.channel = new PluginChannel(guest.port);
    guest.onOutput((stream, line) => (stream === GuestOutputStream.STDERR ? console.warn(`[${label}] ${line}`) : console.info(`[${label}] ${line}`)));
    guest.onExit((code, signal) => {
      if (this.guest !== guest) return;
      this.alive = false;
      this.channel?.close(new Error(`render host exited (${signal ?? code})`));
      console.warn(`[${label}] process ${guest.pid} exited (${signal ?? code}); the next request starts a new one.`);
    });
  }

  /** One page. A render that misses the deadline kills the process: a hung theme must not hold a request open. */
  async render(request: IThemeRenderRequest): Promise<IThemeSsrMarkupParts | null> {
    if (!this.channel || !this.isAlive) return null;
    const channel = this.channel;
    this.inFlight += 1;
    try {
      const answer = await channel.request<IThemeSsrMarkupParts | { missingRef: true } | null>('render', this.wire(request, false), this.settings.timeoutMs);
      // The process dropped a payload it was sent earlier (its own bound): send this one in full.
      if (answer && 'missingRef' in answer) {
        return await channel.request<IThemeSsrMarkupParts | null>('render', this.wire(request, true), this.settings.timeoutMs);
      }
      return answer;
    } catch (error) {
      console.warn(`[render-host:${this.generation.themeSlug}] render failed: ${error instanceof Error ? error.message : String(error)}`);
      this.stop();
      return null;
    } finally {
      this.inFlight -= 1;
      if (this.retiring && this.inFlight === 0) this.stop();
    }
  }

  /** The fingerprints this process has been sent, so the same config or dictionary crosses only once. */
  private readonly sentRefs = new Set<string>();

  private wire(request: IThemeRenderRequest, full: boolean): IThemeRenderWireRequest {
    const { config, serverTranslations, ...rest } = request;
    const refs = { config: `c:${PayloadFingerprint.of(config)}`, serverTranslations: `t:${PayloadFingerprint.of(serverTranslations)}` };
    const wire: IThemeRenderWireRequest = { ...rest, refs };
    // Marked sent BEFORE the message goes: the channel delivers in order, so a concurrent render that
    // sends only the ref always reaches the process after the one carrying the value.
    if (full || !this.sentRefs.has(refs.config)) wire.config = config;
    if (full || !this.sentRefs.has(refs.serverTranslations)) wire.serverTranslations = serverTranslations;
    if (this.sentRefs.size > 64) this.sentRefs.clear();
    this.sentRefs.add(refs.config);
    this.sentRefs.add(refs.serverTranslations);
    return wire;
  }

  /**
   * A newer world replaced this one: stop once the renders already running here finish, so no page is
   * cut off mid-render. Until then the process keeps serving those requests and nothing else is sent to it.
   */
  retire(): void {
    this.retiring = true;
    if (this.inFlight === 0) this.stop();
  }

  /** For good: a host stopped while it starts never becomes one. */
  stop(): void {
    this.stopped = true;
    this.alive = false;
    this.guest?.kill('SIGKILL');
    this.guest = null;
    this.channel?.close();
    this.channel = null;
  }
}
