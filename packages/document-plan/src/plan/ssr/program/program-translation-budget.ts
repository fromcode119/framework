import { readFileSync } from 'node:fs';

/**
 * How much memory one translation may use: what the container has free now, less a reserve, and never more than
 * the most a translation has needed. The translator stops itself at this figure, so a site that needs more renders
 * in Node instead of the system killing the container's processes, every site's with them.
 */
export class ProgramTranslationBudget {
  /** The most a translation is given: the largest site measured peaks at about 300 MiB held, 312 MiB resident. */
  static readonly CEILING_MB = 384;
  /** What is left for the rest of the container while a translation runs: growth of the servers, new requests. */
  static readonly RESERVE_MB = 24;
  /** Below this a translation is not started: it could not finish, and the site renders in Node. */
  static readonly FLOOR_MB = 64;

  /**
   * The limit to pass the translator, in MiB; null when too little is free to translate at all. Outside a
   * container with a memory limit nothing is known to be free, so the ceiling applies.
   */
  static limitMb(read: (file: string) => string | null = ProgramTranslationBudget.readFile): number | null {
    const free = ProgramTranslationBudget.freeMb(read);
    if (free === null) return ProgramTranslationBudget.CEILING_MB;
    const limit = Math.min(ProgramTranslationBudget.CEILING_MB, Math.floor(free - ProgramTranslationBudget.RESERVE_MB));
    return limit >= ProgramTranslationBudget.FLOOR_MB ? limit : null;
  }

  /** The container's limit less what its processes hold (the page cache the system gives back is not held). */
  static freeMb(read: (file: string) => string | null): number | null {
    const v2Max = ProgramTranslationBudget.number(read('/sys/fs/cgroup/memory.max'));
    const v2Used = ProgramTranslationBudget.number(read('/sys/fs/cgroup/memory.current'));
    if (v2Max !== null && v2Used !== null) {
      return (v2Max - Math.max(0, v2Used - ProgramTranslationBudget.stat(read('/sys/fs/cgroup/memory.stat'), 'inactive_file'))) / 1048576;
    }
    const v1Max = ProgramTranslationBudget.number(read('/sys/fs/cgroup/memory/memory.limit_in_bytes'));
    const v1Used = ProgramTranslationBudget.number(read('/sys/fs/cgroup/memory/memory.usage_in_bytes'));
    if (v1Max !== null && v1Used !== null && v1Max < 2 ** 52) {
      return (v1Max - Math.max(0, v1Used - ProgramTranslationBudget.stat(read('/sys/fs/cgroup/memory/memory.stat'), 'total_inactive_file'))) / 1048576;
    }
    return null;
  }

  private static number(text: string | null): number | null {
    const value = Number((text ?? '').trim());
    return text !== null && /^\d+$/.test(text.trim()) && Number.isFinite(value) ? value : null;
  }

  private static stat(text: string | null, key: string): number {
    const line = (text ?? '').split('\n').find((entry) => entry.startsWith(`${key} `));
    return line ? Number(line.split(' ')[1]) || 0 : 0;
  }

  private static readFile(file: string): string | null {
    try {
      return readFileSync(file, 'utf8');
    } catch {
      return null;
    }
  }
}
