import { PluginGuestFreeMemory } from '@core/plugin/host/memory/plugin-guest-free-memory';

/**
 * When a plugin's process gives back memory it no longer uses: in a quiet moment, after it has worked.
 *
 * A server runs one process per plugin. V8 collects only while a process allocates and the C allocator keeps
 * most of what was freed, so each process stayed for good at the size of its busiest minute — starting up
 * included, which every plugin does. Work is counted as processor time, so a plugin's own timers count the same
 * as requests. Releasing takes tens of milliseconds and blocks the process, hence never while it is busy.
 */
export class PluginGuestIdleMemory {
  static readonly CHECK_MS = 10_000;
  /** Less processor time than this since the last check is a quiet moment (5 % of a core). */
  static readonly QUIET_MS = 500;
  /** Processor time that leaves enough behind to be worth releasing again. */
  static readonly WORK_MS = 3_000;

  private timer: NodeJS.Timeout | null = null;
  private last = 0;
  /** Starting up is work: the first quiet moment always releases. */
  private worked = PluginGuestIdleMemory.WORK_MS;

  constructor(
    private readonly memory: Pick<PluginGuestFreeMemory, 'release'> = new PluginGuestFreeMemory(),
    private readonly processorMs: () => number = PluginGuestIdleMemory.processorMs,
  ) {}

  static processorMs(): number {
    const { user, system } = process.cpuUsage();
    return (user + system) / 1000;
  }

  start(): void {
    if (this.timer) return;
    this.last = this.processorMs();
    this.timer = setInterval(() => this.check(), PluginGuestIdleMemory.CHECK_MS);
    this.timer.unref();
  }

  private check(): void {
    const now = this.processorMs();
    const used = now - this.last;
    this.last = now;
    this.worked += used;
    if (used >= PluginGuestIdleMemory.QUIET_MS || this.worked < PluginGuestIdleMemory.WORK_MS) return;
    this.memory.release();
    this.worked = 0;
    // Releasing is not the plugin's work.
    this.last = this.processorMs();
  }
}
