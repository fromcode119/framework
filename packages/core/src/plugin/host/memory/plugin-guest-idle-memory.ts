import { IIdleMemoryLimits } from '@core/plugin/host/memory/interfaces/idle-memory-limits.interface';
import { PluginGuestFreeMemory } from '@core/plugin/host/memory/plugin-guest-free-memory';

/**
 * When a plugin's process gives back memory it no longer uses: in a quiet moment, after it has worked.
 *
 * A server runs one process per plugin. V8 collects only while a process allocates and the C allocator keeps
 * most of what was freed, so each process stayed for good at the size of its busiest minute — starting up
 * included, which every plugin does. Work is counted as processor time, so a plugin's own timers count the same
 * as requests; a short burst that leaves the process much larger counts by its size. Releasing takes tens of milliseconds and blocks the process, hence never while it is busy.
 *
 * The api uses it too, with limits of its own (`limits`): it is never as quiet as a plugin.
 */
export class PluginGuestIdleMemory {
  static readonly CHECK_MS = 10_000;
  /** Less processor time than this since the last check is a quiet moment (5 % of a core). */
  static readonly QUIET_MS = 500;
  /** Processor time that leaves enough behind to be worth releasing again. */
  static readonly WORK_MS = 3_000;
  /** Growth since the last release that is worth one whatever the work took: a burst under WORK_MS kept 100 MB. */
  static readonly GROWN_BYTES = 16 * 1024 * 1024;

  private timer: NodeJS.Timeout | null = null;
  private last = 0;
  /** Starting up is work: the first quiet moment always releases. */
  private worked: number;
  private size = 0;
  /** Checks since the last release; none yet, so the first one waits for nothing. */
  private checks = Infinity;

  constructor(
    private readonly memory: Pick<PluginGuestFreeMemory, 'release'> = new PluginGuestFreeMemory(),
    private readonly processorMs: () => number = PluginGuestIdleMemory.processorMs,
    private readonly residentBytes: () => number = () => process.memoryUsage.rss(),
    private readonly limits: IIdleMemoryLimits = { quietMs: PluginGuestIdleMemory.QUIET_MS, workMs: PluginGuestIdleMemory.WORK_MS, grownBytes: PluginGuestIdleMemory.GROWN_BYTES },
  ) {
    this.worked = limits.workMs;
  }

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
    this.checks += 1;
    if (used >= this.limits.quietMs || this.checks * PluginGuestIdleMemory.CHECK_MS < (this.limits.betweenMs ?? 0)) return;
    const grown = this.residentBytes() - this.size;
    if (this.worked < this.limits.workMs && grown < this.limits.grownBytes) return;
    this.memory.release();
    this.worked = 0;
    this.checks = 0;
    // What is left is in use: only growth past it counts, so a plugin that keeps more is not asked again.
    this.size = this.residentBytes();
    // Releasing is not the plugin's work.
    this.last = this.processorMs();
  }
}
