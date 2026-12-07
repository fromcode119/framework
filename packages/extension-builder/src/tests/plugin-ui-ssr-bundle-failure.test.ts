import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PluginUiViteCompiler } from '@extension-builder/compile/plugin-ui-vite-compiler';

describe('PluginUiViteCompiler server bundle', () => {
  afterEach(() => vi.restoreAllMocks());

  it('names the plugin and the reason when its server bundle cannot be built, and does not fail the build', async () => {
    const written: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    });
    const missing = path.join(mkdtempSync(path.join(tmpdir(), 'ssr-')), 'no-vite-here');
    const compiler = new PluginUiViteCompiler() as unknown as {
      buildSsrBundle(viteDir: string, stagingDir: string, uiDir: string, slug: string, namespace: string, ssrOutDir: string): Promise<void>;
    };

    await expect(compiler.buildSsrBundle(missing, missing, missing, 'shop-widget', 'shop', missing)).resolves.toBeUndefined();

    expect(written.join('')).toMatch(/^shop-widget: built without a server bundle \(ui-ssr\), so the storefront renders it in the browser only: .+/);
  });
});
