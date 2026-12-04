import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { PluginUiLazyJsonPlugin } from '@sdk/vite/plugin-ui-lazy-json-plugin';

/** Builds a tiny SSR bundle that globs `i18n/*.json` the way a plugin's storefront entry does. */
async function bundle(files: Record<string, unknown>): Promise<{ text: string; loaded: Record<string, any>; outDir: string }> {
  const root = mkdtempSync(path.join(tmpdir(), 'lazy-json-'));
  mkdirSync(path.join(root, 'i18n'));
  for (const [name, value] of Object.entries(files)) writeFileSync(path.join(root, 'i18n', `${name}.json`), JSON.stringify(value));
  writeFileSync(path.join(root, 'entry.ts'), "export default import.meta.glob('./i18n/*.json', { eager: true });\n");
  const outDir = path.join(root, 'out');
  await build({
    root,
    logLevel: 'silent',
    configFile: false,
    plugins: [PluginUiLazyJsonPlugin.create()],
    build: { ssr: path.join(root, 'entry.ts'), outDir, minify: false, rollupOptions: { output: { entryFileNames: 'entry.mjs' } } },
  });
  const file = path.join(outDir, 'entry.mjs');
  const loaded = (await import(pathToFileURL(file).href)).default as Record<string, any>;
  return { text: readFileSync(file, 'utf8'), loaded, outDir };
}

describe('PluginUiLazyJsonPlugin', () => {
  const bg = { shop: { cart: 'Количка', pay: 'Плати' }, hello: 'Здравей' };
  const en = { shop: { cart: 'Cart', pay: 'Pay' }, hello: 'Hello' };

  it('serves a dictionary that reads exactly like the parsed JSON', async () => {
    const { loaded } = await bundle({ bg, en });
    const dict = loaded['./i18n/bg.json'].default;
    expect(Object.keys(dict)).toEqual(Object.keys(bg));
    expect(Object.entries(dict)).toEqual(Object.entries(bg));
    expect({ ...dict }).toEqual(bg);
    expect(dict.shop.cart).toBe('Количка');
    expect('hello' in dict).toBe(true);
    expect('missing' in dict).toBe(false);
    expect(Array.isArray(dict)).toBe(false);
    expect(typeof dict).toBe('object');
    expect(JSON.parse(JSON.stringify(dict))).toEqual(bg);
  });

  it('opens a language only when it is read', async () => {
    const { loaded, outDir } = await bundle({ bg, en });
    // The bundle imported without opening a dictionary: take one away and importing is unaffected, reading it is not.
    const gone = readdirSync(path.join(outDir, 'i18n')).find((name) => name.endsWith('bg.json'))!;
    rmSync(path.join(outDir, 'i18n', gone));
    expect(() => Object.keys(loaded['./i18n/bg.json'].default)).toThrow(/ENOENT/);
    expect(Object.keys(loaded['./i18n/en.json'].default)).toEqual(Object.keys(en));
  });

  it('keeps a dictionary with a __proto__ key as a plain key', async () => {
    const { loaded } = await bundle({ bg: JSON.parse('{"__proto__":{"x":1},"a":"b"}') });
    const dict = loaded['./i18n/bg.json'].default;
    expect(Object.keys(dict)).toEqual(['__proto__', 'a']);
    expect(Object.getPrototypeOf({ ...dict })).toBe(Object.prototype);
  });

  it('leaves a JSON file outside an i18n folder to the normal loader', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'lazy-json-'));
    writeFileSync(path.join(root, 'data.json'), '{"a":1}');
    writeFileSync(path.join(root, 'entry.ts'), "import data from './data.json'; export default data;\n");
    await build({
      root, logLevel: 'silent', configFile: false, plugins: [PluginUiLazyJsonPlugin.create()],
      build: { ssr: path.join(root, 'entry.ts'), outDir: path.join(root, 'out'), minify: false, rollupOptions: { output: { entryFileNames: 'entry.mjs' } } },
    });
    const text = readFileSync(path.join(root, 'out', 'entry.mjs'), 'utf8');
    expect(text).not.toContain('lazyJson');
  });
});
