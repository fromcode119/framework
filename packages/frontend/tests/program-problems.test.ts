import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ProgramProblems } from '@/lib/ssr/program/program-problems';

/**
 * A native program is served only when its translator listed nothing it cannot run, so reading that list
 * wrongly is either a page drawn by a program that lacks a built-in, or a site kept on Node for nothing.
 */
describe('ProgramProblems', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('reads every entry the translator lists under its headings', () => {
    const output = [
      'program.json: 120 declarations, 40 modules, entries page; 812 ms',
      '2 part(s) could not be translated:',
      '  theme/ui-ssr/entry.mjs:10 unsupported statement LabeledStatement: outer: for (…)',
      '  theme/ui-ssr/entry.mjs:44 library x has no runtime export y: y()',
      '1 built-in(s) are not implemented:',
      '  Intl.NumberFormat is not implemented (theme/ui-ssr/entry.mjs:90)',
    ].join('\n');
    expect(ProgramProblems.parse(output)).toEqual([
      'theme/ui-ssr/entry.mjs:10 unsupported statement LabeledStatement: outer: for (…)',
      'theme/ui-ssr/entry.mjs:44 library x has no runtime export y: y()',
      'Intl.NumberFormat is not implemented (theme/ui-ssr/entry.mjs:90)',
    ]);
  });

  it('finds nothing in the output of a translation that took everything', () => {
    expect(ProgramProblems.parse('program.json: 120 declarations, 40 modules, entries page; 812 ms\n')).toEqual([]);
  });

  it('keeps the list beside the program, and has none for a program translated without one', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'program-problems-'));
    dirs.push(dir);
    expect(ProgramProblems.read(dir)).toBeNull();
    ProgramProblems.write(dir, ['a.ts:1 namespace import: x']);
    expect(ProgramProblems.read(dir)).toEqual(['a.ts:1 namespace import: x']);
    const clean = mkdtempSync(path.join(os.tmpdir(), 'program-problems-'));
    dirs.push(clean);
    ProgramProblems.write(clean, []);
    expect(ProgramProblems.read(clean)).toEqual([]);
  });
});
