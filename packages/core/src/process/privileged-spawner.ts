import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { LineSplitter } from '@core/process/line-splitter';
import { SpawnerGuests } from '@core/process/spawner-guests';
import { GuestResourceWatchdog } from '@core/process/guest-resource-watchdog';
import { GuestLaunchCommand } from '@core/process/guest-launch-command';
import { GuestDiskUsage } from '@core/process/guest-disk-usage';
import { PluginChannel } from '@core/plugin/host/plugin-channel';
import { IGuestIdentity } from '@core/process/interfaces/guest-identity.interface';
import { IGuestProcessSpec } from '@core/process/interfaces/guest-process-spec.interface';
import { INativeGuestSpec } from '@core/process/interfaces/native-guest-spec.interface';
import { IMessagePort } from '@core/process/interfaces/message-port.interface';
import { ISpawnerPrepared } from '@core/process/interfaces/spawner-prepared.interface';
import { MessagePortEvent } from '@core/process/enums/message-port-event.enum';
import { GuestOutputStream } from '@core/process/enums/guest-output-stream.enum';
import { SpawnerMessage } from '@core/process/enums/spawner-message.enum';
import { GuestEnvironment } from '@core/process/guest-environment';
import { SpawnerTrust } from '@core/process/spawner-trust';

/**
 * The one process that keeps root after the app gives it up — and does exactly three things with it:
 * makes a guest's directories with the right owners, starts a guest as another user, and kills one.
 *
 * It takes orders from one app only — its parent over IPC, or in the `extension-host` container one
 * api connection — holds no secrets (empty environment), parses nothing a guest sends (a guest's stdout
 * is forwarded as lines, never interpreted), and when that app goes away its guests go with it. As the
 * app's child it then exits too; in `extension-host` it is one of several, and only its own guests go.
 * Everything else — what the guest may call, which tenant it sees — is the host's business on the far
 * side of the guest's socket.
 */
export class PrivilegedSpawner {
  /** True once every shared temp dir was verified closed to guests; no guest starts before. */
  private static sharedRestricted = false;
  /** Added to a guest's score, out of 1000, when the kernel chooses what to stop. */
  private static readonly GUEST_OOM_SCORE = 500;
  private readonly channel: PluginChannel;
  private readonly watchdog = new GuestResourceWatchdog();

  constructor(
    port: IMessagePort,
    private readonly runtimeDir: string,
    private readonly exitWithApp = true,
    /** Shared by every connection in `extension-host`, so one api can take over another's processes. */
    private readonly guests: SpawnerGuests<PrivilegedSpawner> = PrivilegedSpawner.newGuests(0),
    /** What an order may name; by default the project's own plugin data directories, and programs starting inside the project. */
    private readonly trust: SpawnerTrust = SpawnerTrust.configured(runtimeDir),
  ) {
    this.channel = new PluginChannel(port);
    this.channel.serve((type, payload) => this.handle(type, payload));
    this.channel.onNotify((type, payload) => { if (type === String(SpawnerMessage.KILL.value)) this.kill(String(payload?.id ?? ''), payload?.signal); });
    port.on(MessagePortEvent.DISCONNECT, () => this.shutdown());
  }

  private async handle(type: string, payload: any): Promise<unknown> {
    switch (type) {
      // The kernel it sees: the box's own, or a sandboxing runtime's (gVisor reports its own) — what the admin shows.
      case String(SpawnerMessage.PING.value): return { pid: process.pid, kernel: os.release() };
      case String(SpawnerMessage.PREPARE.value): return this.prepare(payload);
      case String(SpawnerMessage.SPAWN.value): return this.spawn(payload);
      case String(SpawnerMessage.INVENTORY.value): return this.guests.inventory().map((listing) => ({ ...listing, guestDir: path.join(this.runtimeDir, listing.id, 'guest') }));
      case String(SpawnerMessage.CLAIM.value): return this.guests.claim(PrivilegedSpawner.safeId(String(payload?.id ?? '')), this);
      default: throw new Error(`spawner: unknown message "${type}"`);
    }
  }

  /**
   * `<runtime>/<id>/host` — owner app, group guest, 0710: the app creates its listening socket here
   * and only the guest can walk in to connect. `<runtime>/<id>/guest` — owner guest, group app,
   * 0710: the mirror image for the guest's own server. Writable dirs become the guest's, 0700.
   */
  private prepare(args: { id: string; identity: IGuestIdentity; appUid: number; appGid: number; writableDirs: string[] }): ISpawnerPrepared {
    this.trust.app(args.appUid, args.appGid);
    this.trust.identity(args.identity, args.appUid, args.appGid);
    const writable = args.writableDirs.map((dir) => this.trust.writableDir(dir));
    const warnings: string[] = [];
    PrivilegedSpawner.restrictSharedDirs(args.appGid);
    const base = path.join(this.runtimeDir, PrivilegedSpawner.safeId(args.id));
    const hostDir = path.join(base, 'host');
    const guestDir = path.join(base, 'guest');
    PrivilegedSpawner.own(this.runtimeDir, 0, 0, 0o711, warnings);
    PrivilegedSpawner.own(base, 0, 0, 0o711, warnings);
    PrivilegedSpawner.own(hostDir, args.appUid, args.identity.gid, 0o710, warnings);
    PrivilegedSpawner.own(guestDir, args.identity.uid, args.appGid, 0o710, warnings);
    // The guest's own temp directory (TMPDIR): inside the guest dir, so it is measured with the rest of what it owns.
    PrivilegedSpawner.own(path.join(guestDir, 'tmp'), args.identity.uid, args.identity.gid, 0o700, warnings);
    for (const dir of writable) PrivilegedSpawner.own(dir, args.identity.uid, args.identity.gid, 0o700, warnings);
    return { hostDir, guestDir, warnings };
  }

  /**
   * Makes `dir` (and any missing parent) and gives it to `uid:gid`. Root runs this and a guest may control a
   * parent, so no component is followed through a link: each is opened relative to its parent's descriptor with
   * O_NOFOLLOW | O_DIRECTORY (a link is refused), and owner and mode are set on the descriptor.
   */
  private static own(dir: string, uid: number, gid: number, mode: number, warnings: string[]): void {
    const fd = PrivilegedSpawner.openDirectory(dir);
    try {
      fs.fchownSync(fd, uid, gid);
      fs.fchmodSync(fd, mode);
    } catch (error) {
      // A bind mount from a host that refuses ownership changes (Docker Desktop). The directory exists;
      // the guest's user may or may not be able to use it — that is the deployment's fact to know.
      warnings.push(`could not own ${dir} as ${uid}:${gid}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      fs.closeSync(fd);
    }
  }

  private static openDirectory(dir: string): number {
    if (!path.isAbsolute(dir)) throw new Error(`spawner: refusing relative path ${dir}`);
    const flags = fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW;
    // Linux: a component is reached through the parent's descriptor, so a link swapped in between steps cannot redirect it.
    const viaProc = fs.existsSync('/proc/self/fd');
    let fd = fs.openSync('/', fs.constants.O_RDONLY | fs.constants.O_DIRECTORY);
    let walked = '/';
    // Without /proc (a developer's macOS, where /var itself is a link) only what is below the resolved existing
    // ancestor is checked; production is Linux and takes the descriptor path above.
    const full = path.resolve(dir);
    let start = '/';
    let rest = full;
    if (!viaProc) {
      // The first existing component is itself checked: only ITS parent is resolved and trusted.
      let ancestor = full;
      while (!fs.lstatSync(ancestor, { throwIfNoEntry: false }) && ancestor !== '/') ancestor = path.dirname(ancestor);
      const trusted = fs.realpathSync(path.dirname(ancestor));
      start = trusted;
      rest = path.join(trusted, path.relative(path.dirname(ancestor), full));
      walked = trusted;
      fs.closeSync(fd);
      fd = fs.openSync(trusted, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY);
    }
    for (const part of path.relative(start, rest).split(path.sep).filter(Boolean)) {
      const next = viaProc ? `/proc/self/fd/${fd}/${part}` : path.join(walked, part);
      try {
        if (!viaProc && fs.lstatSync(next, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('is a link');
        if (!fs.lstatSync(next, { throwIfNoEntry: false })) fs.mkdirSync(next);
        const child = fs.openSync(next, flags);
        fs.closeSync(fd);
        fd = child;
      } catch (error) {
        fs.closeSync(fd);
        throw new Error(`spawner: refusing ${dir}: ${part} is a link or not a directory (${error instanceof Error ? error.message : String(error)})`);
      }
      walked = path.join(walked, part);
    }
    return fd;
  }

  private spawn(args: (IGuestProcessSpec & { hostSocket: string }) | INativeGuestSpec): { pid: number } {
    const id = PrivilegedSpawner.safeId(args.id);
    if (!args.identity) throw new Error(`spawner: guest "${id}" has no identity`);
    // The app's ids are not known here; what must hold regardless is that the guest is in the guest range and own group.
    this.trust.identity(args.identity, 0, 0);
    const cwd = this.trust.cwd(args.cwd);
    const writableDirs = args.writableDirs.map((dir) => this.trust.writableDir(dir));
    if (!PrivilegedSpawner.sharedRestricted) throw new Error('spawner: the shared temp dirs are not restricted yet; prepare comes before spawn');
    // A replaced guest (restart, reload): its predecessor may still be exiting. Kill it and forget it
    // now — its exit notification carries ITS pid, so the host will not mistake it for the new one.
    const previous = this.guests.child(id);
    if (previous) {
      this.guests.stop(id);
      this.guests.removeIf(id, previous);
    }
    // A native program runs as itself; a Node guest runs as this node with its script and the socket to call back on.
    const launch = 'executable' in args
      ? GuestLaunchCommand.build(PrivilegedSpawner.nativeProgram(args.executable), args.args, args.resourceLimits)
      : GuestLaunchCommand.build(process.execPath, [...args.execArgv, args.entryPath, ...args.args, '--fc-host-socket', args.hostSocket], args.resourceLimits);
    const child = spawn(launch.command, launch.args, {
      cwd,
      // Nothing from this process: no database URL, no secrets — only the allocator setting.
      env: GuestEnvironment.build(process.env, path.join(this.runtimeDir, id, 'guest', 'tmp')),
      uid: args.identity.uid,
      gid: args.identity.gid,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (!child.pid) throw new Error(`spawner: could not start guest "${id}"`);
    PrivilegedSpawner.preferToStop(child.pid);
    this.guests.add(id, child, this, args.label ?? null, args.identity.uid);
    // To every api that holds it now — the one that started it, and any that took it over since.
    const tell = (type: string, payload: Record<string, unknown>) => { for (const holder of this.guests.holders(id)) holder.channel.notify(type, payload); };
    const out = new LineSplitter((line) => tell(String(SpawnerMessage.OUTPUT.value), { id, stream: String(GuestOutputStream.STDOUT.value), line }));
    const err = new LineSplitter((line) => tell(String(SpawnerMessage.OUTPUT.value), { id, stream: String(GuestOutputStream.STDERR.value), line }));
    child.stdout?.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => err.push(chunk));
    // Its share of the machine, counted over every process running as its user; past it, all of them stop.
    let stoppedFor: string | null = null;
    const unwatch = args.resourceLimits
      ? this.watchdog.watch({ pid: child.pid, uid: args.identity.uid, dirs: [...writableDirs, path.join(this.runtimeDir, id, 'guest')] }, args.resourceLimits, (reason) => {
        stoppedFor = reason;
        tell(String(SpawnerMessage.OUTPUT.value), { id, stream: String(GuestOutputStream.STDERR.value), line: `[resource limit] this process ${reason} — stopping it` });
        PrivilegedSpawner.killUser(args.identity!.uid);
        child.kill('SIGKILL');
      })
      : null;
    child.on('exit', (code, signal) => {
      unwatch?.();
      // A site plugin's temp files go with its LAST process — not while a replacement of it still runs.
      if (args.resourceLimits && args.identity && GuestResourceWatchdog.pidsOf(args.identity.uid).length === 0) {
        GuestDiskUsage.removeShared(args.identity.uid);
      }
      out.flush();
      err.flush();
      const holders = this.guests.holders(id);
      this.guests.removeIf(id, child);
      // Every process of a plugin has its own id (`plugin-<slug>.<n>`), so its sockets' directory is its
      // alone: gone with it, or a plugin replaced a hundred times would leave a hundred behind.
      if (!this.guests.child(id)) fs.rmSync(path.join(this.runtimeDir, id), { recursive: true, force: true });
      for (const holder of holders) holder.channel.notify(String(SpawnerMessage.EXIT.value), { id, pid: child.pid, code, signal, reason: stoppedFor });
    });
    child.on('error', (error) => tell(String(SpawnerMessage.OUTPUT.value), { id, stream: String(GuestOutputStream.STDERR.value), line: `spawn error: ${error.message}` }));
    return { pid: child.pid };
  }

  /**
   * The places any user may write (`/tmp`, `/var/tmp`, `/run/lock`, `/dev/shm`) become root:<app group> 1770: the
   * app (its own group) keeps writing there — its caches, the native renderer's directory, the translator — and a
   * guest, whose gid is its own and whose supplementary groups are dropped, can neither create a file nor list what
   * the others keep, and it cannot pass through to a path it guesses: with the execute bit for others, any guest
   * could open any world-readable file below them, another site's program with it. What a guest must read is copied
   * into its own directory instead (`INativeGuestSpec.files`). Guests are pointed at a temp dir of their own (`TMPDIR`). Done as root on the descriptor, so a
   * link is never followed, before any guest starts: `spawn` refuses until it was.
   */
  static restrictSharedDirs(appGid: number, dirs: string[] = GuestDiskUsage.SHARED_DIRS): void {
    if (!Number.isSafeInteger(appGid) || appGid < 0) throw new Error(`spawner: the app group ${String(appGid)} is not a group id`);
    const failures: string[] = [];
    for (const dir of dirs) {
      let fd: number;
      try {
        fd = fs.openSync(dir, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
      } catch (error) {
        // Only a directory that is not there is "nothing to close"; a link, a refusal or no descriptors left is a failure.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') failures.push(`${dir} (${(error as NodeJS.ErrnoException).code ?? 'error'})`);
        continue;
      }
      try {
        // Separately, and the end state is read back: it must be exactly root:<app group> 1770.
        try { fs.fchownSync(fd, 0, appGid); } catch { /* checked below */ }
        try { fs.fchmodSync(fd, 0o1770); } catch { /* checked below */ }
        const stat = fs.fstatSync(fd);
        if (stat.uid !== 0 || stat.gid !== appGid || (stat.mode & 0o7777) !== 0o1770) failures.push(`${dir} (owner ${stat.uid}:${stat.gid}, mode ${(stat.mode & 0o7777).toString(8)})`);
      } finally {
        fs.closeSync(fd);
      }
    }
    PrivilegedSpawner.sharedRestricted = failures.length === 0;
    if (failures.length) {
      const reason = `spawner: will not start guests: could not close ${failures.join(', ')} to them`;
      process.stderr.write(`[spawner] ${reason}\n`);
      throw new Error(reason);
    }
  }

  /**
   * When the container is out of memory the kernel stops the largest process it finds; told so, it takes a guest,
   * which is started again, and not the app everybody's pages come from. Where the system refuses, its own choice stays.
   */
  private static preferToStop(pid: number): void {
    try { fs.writeFileSync(`/proc/${pid}/oom_score_adj`, String(PrivilegedSpawner.GUEST_OOM_SCORE)); } catch { /* not Linux, or already gone */ }
  }

  /** Only an api that holds a process may stop it. */
  private kill(id: string, signal: NodeJS.Signals = 'SIGKILL'): void {
    const safe = PrivilegedSpawner.safeId(id);
    if (!this.guests.isHeldBy(safe, this)) return;
    if (signal === 'SIGKILL') this.guests.stop(safe);
    else this.guests.child(safe)?.kill(signal);
  }

  /**
   * The app is gone. As its own child the spawner goes with it, and its processes (nobody else could
   * hold them) at once. In `extension-host` it only lets go: a process another api took over keeps
   * running, and one nobody holds is stopped after the grace (`SpawnerGuests`).
   */
  private shutdown(): void {
    this.guests.release(this);
    if (this.exitWithApp) process.exit(0);
  }

  /** A guest registry that stops a guest's whole user with it. Every registry that holds guests is made here. */
  static newGuests(graceMs?: number): SpawnerGuests<PrivilegedSpawner> {
    return new SpawnerGuests<PrivilegedSpawner>(graceMs, (uid, spare) => PrivilegedSpawner.killUser(uid, spare));
  }

  /** Every process running as a guest's own user, but for the trees of `spare`. Never the app's or root: a guest uid is only ever a guest. */
  static killUser(uid: number, spare: number[] = []): void {
    if (!(uid > 0) || uid === process.getuid?.()) return;
    for (const pid of GuestResourceWatchdog.pidsOf(uid, spare)) {
      try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
    }
  }

  /** A native guest's program: an absolute path to a file that exists — nothing resolved through PATH. */
  private static nativeProgram(executable: string): string {
    if (!path.isAbsolute(executable) || !fs.statSync(executable, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`spawner: refusing native program "${executable}"`);
    }
    return executable;
  }

  /** Ids name directories; one that is not a plain slug is refused rather than sanitised. */
  private static safeId(id: string): string {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$/.test(id)) throw new Error(`spawner: refusing guest id "${id}"`);
    return id;
  }
}
