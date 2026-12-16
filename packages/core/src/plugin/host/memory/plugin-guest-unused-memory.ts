import { PluginGuestFreeMemory } from '@core/plugin/host/memory/plugin-guest-free-memory';

/**
 * Keeps the memory of a plugin nobody is using on disk instead of in RAM, while its process goes on running.
 *
 * On a server with 40 plugins more than half did nothing for minutes on end, each holding 20-40 MB. Ending such a
 * process and starting it again when needed would bring back the order plugins start in, and whoever asked would
 * wait for the start. Here nothing stops: registrations, timers and connections stay as they are, and the system
 * reads the memory back as it is touched.
 *
 * Use is somebody waiting for an answer: a request, or a call from the platform or another plugin (`used`). A
 * plugin's own scheduled work is not, and runs all the same. A plugin that takes part in the sites' pages is never
 * set aside: a page that needed several at once waited 0.2 s for them. Any other is left alone for hours after use.
 */
export class PluginGuestUnusedMemory {
  static readonly CHECK_MS = 10_000;
  /** After a start the platform opens every site's pages once: a plugin used then takes part in them. */
  static readonly STARTING_MS = 5 * 60_000;
  /** For a plugin nobody has used since its process started, and the least time between two goes. */
  static readonly NEVER_USED_MS = 10 * 60_000;
  static readonly UNUSED_MS = 6 * 60 * 60_000;
  /** More processor time than this since the last check: it is working, scheduled or not. */
  static readonly QUIET_MS = 200;
  /** Its own work brought this much back: worth setting aside again. */
  static readonly GROWN_BYTES = 8 * 1024 * 1024;

  private timer: NodeJS.Timeout | null = null;
  private readonly started = Date.now();
  private since = this.started;
  private inPages = false;
  private patience = PluginGuestUnusedMemory.NEVER_USED_MS;
  private lastProcessor = 0;
  private writing = false;
  /** What it held once settled; null while its memory is where it belongs. */
  private settledBytes: number | null = null;

  constructor(
    private readonly memory: Pick<PluginGuestFreeMemory, 'release' | 'setAside' | 'settle' | 'bringBack'>,
    /** Runs a request through this process, so what answering one needs is in RAM when somebody asks. */
    private readonly rehearse: () => Promise<void>,
    private readonly processorMs: () => number = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; },
    private readonly residentBytes: () => number = () => process.memoryUsage.rss(),
  ) {}

  start(): void {
    if (this.timer) return;
    this.lastProcessor = this.processorMs();
    this.timer = setInterval(() => { void this.check(); }, PluginGuestUnusedMemory.CHECK_MS);
    this.timer.unref();
  }

  /** Somebody is waiting: ask for everything at once before the work touches it piece by piece. */
  used(): void {
    this.since = Date.now();
    this.inPages ||= this.since - this.started < PluginGuestUnusedMemory.STARTING_MS;
    this.patience = PluginGuestUnusedMemory.UNUSED_MS;
    if (!this.writing && this.settledBytes === null) return;
    this.writing = false;
    this.settledBytes = null;
    this.memory.bringBack();
  }

  private async check(): Promise<void> {
    const processor = this.processorMs();
    const worked = processor - this.lastProcessor;
    this.lastProcessor = processor;
    if (worked >= PluginGuestUnusedMemory.QUIET_MS) return;

    if (this.writing) {
      this.memory.settle();
      this.writing = false;
      this.settledBytes = this.residentBytes();
      await this.rehearse();
      if (this.settledBytes !== null) this.settledBytes = this.residentBytes();
    } else if (!this.inPages && Date.now() - this.since >= this.patience && this.worthIt()) {
      // The next go is at least this far away, whatever its own work brings back.
      this.since = Date.now();
      this.patience = PluginGuestUnusedMemory.NEVER_USED_MS;
      this.settledBytes = null;
      this.memory.release();
      this.writing = this.memory.setAside();
    }
    this.lastProcessor = this.processorMs();
  }

  private worthIt(): boolean {
    return this.settledBytes === null || this.residentBytes() - this.settledBytes >= PluginGuestUnusedMemory.GROWN_BYTES;
  }
}
