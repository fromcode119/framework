import { ProgramTranslation, ThemeLocation } from '@fromcode119/document-plan';
import { describe, expect, it, vi } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const state = vi.hoisted(() => ({ limit: 100 as number | null }));
vi.mock('../../document-plan/src/plan/ssr/program/program-translation-budget', () => ({ ProgramTranslationBudget: { limitMb: () => state.limit } }));


/**
 * A translation that stopped itself for memory fails the same way at the same limit, and each attempt grows to
 * the limit and is thrown away: it is not tried again for that signature until more is offered.
 */
describe('ProgramTranslation after the translator ran out of memory', () => {
  it('does not try the same signature again until the limit has grown by the margin', async () => {
    const frontendDir = mkdtempSync(path.join(os.tmpdir(), 'program-translation-oom-'));
    mkdirSync(path.join(frontendDir, 'dist-host', 'lyite-prelude'), { recursive: true });
    writeFileSync(path.join(frontendDir, 'dist-host', 'lyite-prelude', 'prelude.json'), '{}');
    const attempts = path.join(frontendDir, 'attempts');
    writeFileSync(attempts, '');
    // A translator that counts its starts and stops the way one does past its memory limit.
    const binary = path.join(frontendDir, 'dist-host', 'template-renderer');
    writeFileSync(binary, `#!${process.execPath}\nrequire('node:fs').appendFileSync(${JSON.stringify(attempts)}, 'x');\nprocess.exit(3);\n`);
    chmodSync(binary, 0o755);
    const generation = { token: `oom-${process.pid}`, signature: `oom-${process.pid}`, themeSlug: 'none', theme: ThemeLocation.of('/none', 'none', ''), pluginSlugs: new Set<string>() } as never;
    const tried = () => readFileSync(attempts, 'utf8').length;
    const programFor = () => ProgramTranslation.programFor(generation, frontendDir, [], () => Promise.resolve(null));

    state.limit = 100;
    expect(await programFor()).toBeNull();
    expect(tried()).toBe(1);

    expect(await programFor()).toBeNull();
    state.limit = 120;
    expect(await programFor()).toBeNull();
    expect(tried()).toBe(1);

    state.limit = 132;
    expect(await programFor()).toBeNull();
    expect(tried()).toBe(2);
  });
});
