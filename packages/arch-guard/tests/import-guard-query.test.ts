import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ImportGuard } from '../src/import-guard';

describe('ImportGuard.resolveSpecifier with a Vite query', () => {
  let dir = '';

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'import-query-'));
    mkdirSync(path.join(dir, 'src'));
    writeFileSync(path.join(dir, 'src', 'page.html'), '<main></main>');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const resolve = (spec: string) => ImportGuard.resolveSpecifier(spec, path.join(dir, 'src', 'page.ts'), dir);

  it('finds the file the query is asked about', () => {
    expect(resolve('./page.html?raw')).toBe(path.join(dir, 'src', 'page.html'));
  });

  it('still reports a file that is not there', () => {
    expect(resolve('./gone.html?raw')).toBeNull();
  });
});
