import { ProgramTranslation, ThemeLocation } from '@fromcode119/document-plan';
import { ProgramTranslationQueue } from '../../document-plan/src/plan/ssr/program/program-translation-queue';
import { describe, expect, it } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Translations run one at a time, the largest waiting program first. */
describe('ProgramTranslation order', () => {
  it('starts the largest waiting program first', async () => {
    const frontendDir = mkdtempSync(path.join(os.tmpdir(), 'program-translation-order-'));
    mkdirSync(path.join(frontendDir, 'dist-host', 'lyite-prelude'), { recursive: true });
    writeFileSync(path.join(frontendDir, 'dist-host', 'lyite-prelude', 'prelude.json'), '{}');
    const order = path.join(frontendDir, 'order');
    writeFileSync(order, '');
    const binary = path.join(frontendDir, 'dist-host', 'template-renderer');
    // Each translation says which entry it was asked to translate, then fails: only the order matters here.
    writeFileSync(binary, `#!${process.execPath}\nconst fs = require('node:fs');\nconst build = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));\nfs.appendFileSync(${JSON.stringify(order)}, build.entries.length + ':' + fs.readFileSync(require('node:path').join(require('node:path').dirname(process.argv[3]), 'entry.ts'), 'utf8').split('\\n').filter((l) => l.includes('load:')).length + '\\n');\nprocess.exit(1);\n`);
    chmodSync(binary, 0o755);
    const generation = (name: string, plugins: string[]) => ({ token: `${name}-${process.pid}`, signature: `${name}-${process.pid}`, themeSlug: 'none', theme: ThemeLocation.of('/none', 'none', ''), pluginSlugs: new Set(plugins) }) as never;
    const slow = new Promise<null>((resolve) => setTimeout(() => resolve(null), 0));
    const all = ['a', 'b', 'c'];
    const small = ProgramTranslation.programFor(generation('small', ['a']), frontendDir, all, () => slow);
    const middle = ProgramTranslation.programFor(generation('middle', ['a', 'b']), frontendDir, all, () => Promise.resolve(null));
    const large = ProgramTranslation.programFor(generation('large', ['a', 'b', 'c']), frontendDir, all, () => Promise.resolve(null));
    await Promise.all([small, middle, large]);
    // Plugins per program, in the order they were translated: the first call began at once; of the two that
    // waited, the larger went first.
    expect(readFileSync(order, 'utf8').trim().split('\n').map((line) => Number(line.split(':')[1]))).toEqual([1, 3, 2]);
  });

  it('translates the others while one is still being measured, and that one after it', async () => {
    const queue = ProgramTranslationQueue as unknown as { MEASURING_TURN_MS: number };
    const usual = queue.MEASURING_TURN_MS;
    queue.MEASURING_TURN_MS = 20;
    let answer: (measured: string) => void = () => {};
    const hanging = ProgramTranslationQueue.run(1, () => new Promise<string>((resolve) => { answer = resolve; }), async (measured) => measured);
    expect(await ProgramTranslationQueue.run(1, async () => 'other', async (measured) => measured)).toBe('other');
    answer('hanging');
    expect(await hanging).toBe('hanging');
    queue.MEASURING_TURN_MS = usual;
  });
});
