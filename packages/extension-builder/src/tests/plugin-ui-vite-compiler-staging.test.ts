import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PluginUiViteCompiler } from '@extension-builder/compile/plugin-ui-vite-compiler';

const SDK_VITE_DIR = path.resolve(__dirname, '../../../sdk/src/vite');

describe('PluginUiViteCompiler.stagedFiles', () => {
  it('follows local imports to the end, not one level', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'staged-'));
    writeFileSync(path.join(dir, 'x-vite-config.ts'), "import { A } from './a';\nimport react from '@vitejs/plugin-react';\n");
    writeFileSync(path.join(dir, 'a.ts'), "import { B } from './b';\n");
    writeFileSync(path.join(dir, 'b.ts'), "export class B {}\n");
    writeFileSync(path.join(dir, 'unused.ts'), "export {};\n");
    expect(PluginUiViteCompiler.stagedFiles(dir, 'x')).toEqual(['x-vite-config.ts', 'a.ts', 'b.ts']);
  });

  it('does not loop on a cycle', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'staged-'));
    writeFileSync(path.join(dir, 'x-vite-config.ts'), "import { A } from './a';\n");
    writeFileSync(path.join(dir, 'a.ts'), "import { C } from './x-vite-config';\n");
    expect(PluginUiViteCompiler.stagedFiles(dir, 'x')).toEqual(['x-vite-config.ts', 'a.ts']);
  });

  it.each(['plugin-ui', 'plugin-ui-ssr'])('stages every local import of the real %s config', (base) => {
    const staged = PluginUiViteCompiler.stagedFiles(SDK_VITE_DIR, base);
    expect(staged[0]).toBe(`${base}-vite-config.ts`);
    expect(staged).toContain('plugin-ui-css-as-text-plugin.ts');
    if (base === 'plugin-ui-ssr') expect(staged).toContain('plugin-ui-lazy-json-plugin.ts');
  });
});
