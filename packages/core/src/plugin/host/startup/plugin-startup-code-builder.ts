import fs from 'fs';
import Module from 'module';
import path from 'path';
import { Script } from 'vm';
import { transform } from 'esbuild';

/**
 * Writes the file `PluginStartupCode` runs: the modules a plugin's process loads as it starts, found by loading
 * them. A module loaded only later, by the few plugins that need it, is left in its own file.
 *
 * Only comments and spacing go. Not esbuild's `minifySyntax`: it drops the name of a class expression, and an
 * `Enum` and an error are told by theirs. Run it with the `NODE_ENV` the processes have: React chooses its files by it.
 */
export class PluginStartupCodeBuilder {
  /** What a plugin's process loads: its own entry, and the SDK as plugins ask for it. */
  static readonly ENTRIES = ['@fromcode119/sdk', '@fromcode119/sdk/server', '@fromcode119/sdk/database'] as const;

  private readonly files: string[] = [];
  private readonly asked = new Map<string, Map<string, string>>();

  constructor(private readonly root: string) {}

  /** How many modules were written. */
  async write(target: string, entries: readonly string[]): Promise<number> {
    this.record(entries);
    const held: Array<{ file: string; code: string }> = [];
    for (const file of this.files) {
      const code = await this.compact(file);
      if (code !== null) held.push({ file, code });
    }
    const numbers = new Map(held.map(({ file }, number) => [file, number]));
    const links = held.map(({ file }) => Object.fromEntries(
      [...(this.asked.get(file) ?? [])].filter(([, answer]) => numbers.has(answer)).map(([specifier, answer]) => [specifier, numbers.get(answer)]),
    ));
    const files = held.map(({ file }) => path.relative(this.root, file));
    fs.writeFileSync(target, `module.exports={files:${JSON.stringify(files)},links:${JSON.stringify(links)},code:[\n${held.map(({ code }) => code).join(',\n')}]};\n`);
    return held.length;
  }

  /** Loads the entries and notes every file that runs and every `require` it makes. */
  private record(entries: readonly string[]): void {
    const loader = Module as any;
    const fromDisk = loader._extensions['.js'];
    const load = loader._load;
    loader._extensions['.js'] = (module: NodeJS.Module, filename: string) => {
      this.files.push(filename);
      fromDisk(module, filename);
    };
    loader._load = (specifier: string, parent: NodeJS.Module | undefined, isMain: boolean) => {
      if (parent?.filename && !Module.isBuiltin(specifier)) this.note(parent, specifier);
      return load.call(loader, specifier, parent, isMain);
    };
    try {
      const from = Module.createRequire(path.join(this.root, 'package.json'));
      for (const entry of entries) from(entry);
    } finally {
      loader._extensions['.js'] = fromDisk;
      loader._load = load;
    }
  }

  private note(parent: NodeJS.Module, specifier: string): void {
    let answer: string;
    // An optional dependency that is not there: the module asks again at run time, and is told the same.
    try { answer = (Module as any)._resolveFilename(specifier, parent); } catch { return; }
    const known = this.asked.get(parent.filename) ?? new Map<string, string>();
    known.set(specifier, answer);
    this.asked.set(parent.filename, known);
  }

  /** The module as a function, or null for one that is not CommonJS (it stays in its own file). */
  private async compact(file: string): Promise<string | null> {
    const source = fs.readFileSync(file, 'utf8').replace(/^#!.*/, '');
    // `ascii`: one character beyond Latin-1 anywhere would make V8 keep the whole file in two bytes a character.
    const { code } = await transform(source, { loader: 'js', target: 'node22', minifyWhitespace: true, legalComments: 'none', charset: 'ascii' });
    const wrapped = `function(exports,require,module,__filename,__dirname){${code.trim()}\n}`;
    try { new Script(`(${wrapped})`); } catch { return null; }
    return wrapped;
  }
}
