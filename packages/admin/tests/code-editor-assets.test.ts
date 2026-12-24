import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RuntimeLocationUtils } from '@fromcode119/core/client';
import { CodeEditorAssetEmitter } from '@/lib/code-editor/code-editor-asset-emitter';
import { CodeEditorAssetUrl } from '@/lib/code-editor/code-editor-asset-url';

describe('the console\'s own copy of the code editor', () => {
  let app: string;

  beforeEach(() => {
    app = mkdtempSync(path.join(tmpdir(), 'code-editor-'));
    writeFileSync(path.join(app, 'package.json'), JSON.stringify({ dependencies: { 'monaco-editor': '1.2.3' } }));
  });
  afterEach(() => rmSync(app, { recursive: true, force: true }));

  function install(version: string): void {
    const dir = path.join(app, 'node_modules', 'monaco-editor');
    mkdirSync(path.join(dir, 'min', 'vs'), { recursive: true });
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version }));
    writeFileSync(path.join(dir, 'min', 'vs', 'loader.js'), '');
  }

  it('is written where the browser asks for it, and replaces the previous version', () => {
    install('1.2.3');
    const old = path.join(app, 'public', 'fc-runtime', 'editor', '1.0.0');
    mkdirSync(old, { recursive: true });

    CodeEditorAssetEmitter.emit(app);

    // `public/` is served under the console's base path, whatever this environment's is.
    const base = RuntimeLocationUtils.toAdminAssetPath('/').replace(/\/$/, '');
    const asked = new URL(CodeEditorAssetUrl.root('1.2.3'), 'http://console.test').pathname;
    expect(existsSync(path.join(app, 'public', asked.slice(base.length), 'loader.js'))).toBe(true);
    expect(existsSync(old)).toBe(false);
  });

  it('refuses an installed version the console would not ask for', () => {
    install('1.2.4');
    expect(() => CodeEditorAssetEmitter.emit(app)).toThrow(/1\.2\.4/);
  });
});
