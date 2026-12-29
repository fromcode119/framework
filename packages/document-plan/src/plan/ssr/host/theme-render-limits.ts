import { IGuestResourceLimits } from '@fromcode119/core/process';
import { ThemeRenderSettings } from './theme-render-settings';

/**
 * What one process that draws or translates a theme may use of the machine, the same for every theme. The memory is
 * the operator's (Settings, Infrastructure, Server rendering); the rest bounds what no page needs.
 */
export class ThemeRenderLimits {
  /** Node's own memory beside the heap the setting is a ceiling of. */
  private static readonly NODE_OVERHEAD_MB = 128;
  /** What the translator holds beside the memory it counts and stops itself at. */
  private static readonly TRANSLATOR_OVERHEAD_MB = 64;
  /** Its socket and its temp files: a page is drawn in memory. */
  private static readonly DISK_MB = 64;
  /** A translated program with its index and sources; the largest measured is some tens of megabytes. */
  static readonly PROGRAM_DISK_MB = 256;
  private static readonly TASKS = 128;
  /** One render runs on one core, and Node collects garbage beside it: more than this for half a minute is no page. */
  private static readonly NODE_CPU_PERCENT = 150;

  static forNode(settings: ThemeRenderSettings): IGuestResourceLimits {
    return { memoryMb: settings.memoryMb + ThemeRenderLimits.NODE_OVERHEAD_MB, cpuPercent: ThemeRenderLimits.NODE_CPU_PERCENT, diskMb: ThemeRenderLimits.DISK_MB, maxTasks: ThemeRenderLimits.TASKS };
  }

  /** The native renderer stops each render at its deadline itself, and draws several at once: no bound on its CPU here. */
  static forNative(settings: ThemeRenderSettings): IGuestResourceLimits {
    return { memoryMb: settings.memoryMb, cpuPercent: 0, diskMb: ThemeRenderLimits.DISK_MB, maxTasks: ThemeRenderLimits.TASKS };
  }

  /** Bounded in time by whoever waits for it. */
  static forTranslator(memoryMb: number): IGuestResourceLimits {
    return { memoryMb: memoryMb + ThemeRenderLimits.TRANSLATOR_OVERHEAD_MB, cpuPercent: 0, diskMb: ThemeRenderLimits.PROGRAM_DISK_MB, maxTasks: ThemeRenderLimits.TASKS };
  }
}
