import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { RuntimeAssetConstants } from '@fromcode119/core/constants/runtime-asset.constants';

/**
 * Copies the installed code editor's browser files into the console's own `public/` directory:
 * `<public>/fc-runtime/editor/<version>/vs`. They are served by the console itself, so a code field
 * opens on a network that reaches the console and nothing else. The version is in the path because
 * everything under `fc-runtime` is cached for good; an upgrade mints new addresses.
 *
 * The browser asks for the version the console's package.json names (`CodeEditorAssetUrl`), so a
 * different installed one is refused here instead of answering every code field with a 404.
 */
export class CodeEditorAssetEmitter {
  private static readonly PACKAGE = 'monaco-editor';
  /** The package's prebuilt browser files; the loader resolves everything else beside them. */
  private static readonly FILES = path.join('min', RuntimeAssetConstants.EDITOR_ROOT);

  static emit(appDir: string): { version: string; dir: string } {
    const source = CodeEditorAssetEmitter.packageDir(appDir);
    const version = CodeEditorAssetEmitter.manifest(source).version;
    const asked = CodeEditorAssetEmitter.manifest(appDir).dependencies?.[CodeEditorAssetEmitter.PACKAGE];
    if (version !== asked) throw new Error(`${CodeEditorAssetEmitter.PACKAGE} ${version} is installed, package.json asks for ${asked}`);

    const editors = path.join(appDir, 'public', RuntimeAssetConstants.SEGMENT, RuntimeAssetConstants.EDITOR_SEGMENT);
    if (existsSync(editors)) rmSync(editors, { recursive: true, force: true });
    const dir = path.join(editors, version, RuntimeAssetConstants.EDITOR_ROOT);
    cpSync(path.join(source, CodeEditorAssetEmitter.FILES), dir, { recursive: true });
    return { version, dir };
  }

  /** Where the package is installed. Looked up by directory: its `exports` map does not offer its package.json. */
  private static packageDir(appDir: string): string {
    const roots = createRequire(path.join(appDir, 'package.json')).resolve.paths(CodeEditorAssetEmitter.PACKAGE) ?? [];
    const found = roots.map((root) => path.join(root, CodeEditorAssetEmitter.PACKAGE)).find((dir) => existsSync(path.join(dir, 'package.json')));
    if (!found) throw new Error(`${CodeEditorAssetEmitter.PACKAGE} is not installed`);
    return found;
  }

  private static manifest(dir: string): { version: string; dependencies?: Record<string, string> } {
    return JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
  }
}
