import { describe, expect, it } from 'vitest';
import { ProgramTranslationBudget } from '@/lib/ssr/program/program-translation-budget';

const MB = 1048576;
const files = (max: number | string, current: number, inactive = 0) => (file: string): string | null => ({
  '/sys/fs/cgroup/memory.max': String(max),
  '/sys/fs/cgroup/memory.current': String(current),
  '/sys/fs/cgroup/memory.stat': `anon 1\ninactive_file ${inactive}\n`,
} as Record<string, string>)[file] ?? null;

describe('ProgramTranslationBudget', () => {
  it('gives the free memory less the reserve, never more than the ceiling', () => {
    expect(ProgramTranslationBudget.limitMb(files(512 * MB, 190 * MB))).toBe(298);
    expect(ProgramTranslationBudget.limitMb(files(2048 * MB, 190 * MB))).toBe(384);
  });

  it('does not count the page cache the system gives back', () => {
    expect(ProgramTranslationBudget.limitMb(files(512 * MB, 290 * MB, 100 * MB))).toBe(298);
  });

  it('starts no translation when too little is free', () => {
    expect(ProgramTranslationBudget.limitMb(files(512 * MB, 450 * MB))).toBeNull();
  });

  it('uses the ceiling where there is no container limit', () => {
    expect(ProgramTranslationBudget.limitMb(files('max', 100 * MB))).toBe(384);
    expect(ProgramTranslationBudget.limitMb(() => null)).toBe(384);
  });
});
