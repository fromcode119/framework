import path from 'node:path';
import { CodeEditorAssetEmitter } from '@/lib/code-editor/code-editor-asset-emitter';

/** `tsx code-editor-asset-emitter-cli.ts <appDir>` — the console's `build:editor` script. */
export class CodeEditorAssetEmitterCli {
  static main(argv: string[]): number {
    const [appDir] = argv;
    if (!appDir) {
      console.error('usage: code-editor-asset-emitter-cli <appDir>');
      return 2;
    }
    const { version, dir } = CodeEditorAssetEmitter.emit(path.resolve(appDir));
    console.log(`[code-editor] ${version} -> ${path.relative(process.cwd(), dir)}`);
    return 0;
  }

  static {
    process.exitCode = CodeEditorAssetEmitterCli.main(process.argv.slice(2));
  }
}
