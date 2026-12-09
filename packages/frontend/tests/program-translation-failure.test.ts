import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProgramTranslation } from '@/lib/ssr/program/program-translation';
import { ProgramNativeReport } from '@/lib/ssr/program/program-native-report';

/**
 * A translation that fails (here: the translator exits non-zero, as it does when it passes its memory limit) is
 * that generation's failure alone: no program is returned, so the page renders in Node, no half-written program is
 * left behind, and the reason is kept.
 */
describe('ProgramTranslation when the translator fails', () => {
  it('returns no program, leaves nothing behind and records why', async () => {
    const frontendDir = mkdtempSync(path.join(os.tmpdir(), 'program-translation-'));
    mkdirSync(path.join(frontendDir, 'dist-host', 'lyite-prelude'), { recursive: true });
    writeFileSync(path.join(frontendDir, 'dist-host', 'lyite-prelude', 'prelude.json'), '{}');
    // Node given `build` as a script file to run: it exits 1, as a translator that stopped would exit non-zero.
    symlinkSync(process.execPath, path.join(frontendDir, 'dist-host', 'template-renderer'));
    const generation = { token: `failing-${process.pid}`, signature: 'failing', themeSlug: 'none', pluginSlugs: new Set<string>() } as never;

    const program = await ProgramTranslation.programFor(generation, frontendDir, [], () => Promise.resolve(null));

    expect(program).toBeNull();
    expect(ProgramNativeReport.translationFailure((generation as { token: string }).token)).toBeTruthy();
    const root = path.join(os.tmpdir(), `fromcode-native-${process.getuid?.() ?? 0}`);
    const left = existsSync(root) ? readdirSync(root).filter((name) => name.startsWith(`failing-${process.pid}`)) : [];
    expect(left).toEqual([]);
  });
});
