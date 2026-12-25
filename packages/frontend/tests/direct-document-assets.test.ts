import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DirectDocumentAssets } from '@/direct/direct-document-assets';

/** The native front lays this file over a plan made where the storefront build is not; it must hold the whole set. */
describe('DirectDocumentAssets', () => {
  it('writes the build\'s document assets beside the direct bundle', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'assets-'));
    mkdirSync(path.join(dir, 'dist-direct'));
    try {
      const file = DirectDocumentAssets.write(dir, {
        runtimeScriptPath: () => '/fc-runtime/runtime-a.js',
        layoutInlineCss: () => 'body{}',
        layoutCssPath: () => '/fc-runtime/layout-a.css',
        inlineScripts: () => ({ colorScheme: 'c', session: 's', earlyInteraction: 'e', runtimeBoot: 'r' }),
        bannerCss: () => 'b',
      });
      expect(file).toBe(path.join(dir, 'dist-direct', DirectDocumentAssets.FILE));
      expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
        runtimeScriptPath: '/fc-runtime/runtime-a.js', layoutInlineCss: 'body{}', layoutCssPath: '/fc-runtime/layout-a.css',
        inlineScripts: { colorScheme: 'c', session: 's', earlyInteraction: 'e', runtimeBoot: 'r' }, bannerCss: 'b',
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
