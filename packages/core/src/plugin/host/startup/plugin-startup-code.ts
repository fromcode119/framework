import fs from 'fs';
import Module from 'module';
import path from 'path';
import { IPluginStartupCode } from '@core/plugin/host/startup/interfaces/plugin-startup-code.interface';

/**
 * The framework code every plugin's process loads as it starts, from ONE file instead of some 680.
 *
 * A server runs a process per plugin, and each kept the text of all those files, comments included, and what
 * Node holds per file: more memory than most plugins use themselves, and most of the time a process took to
 * start. `PluginStartupCodeBuilder` writes the same modules into one file without comments and spacing.
 *
 * A module keeps its identity: whoever loads its file — the SDK, a plugin, a module that is not in here — gets
 * the one instance, with the same `__filename` and `require`. Everything else loads from its own file as before,
 * and so does everything when the file is missing or older than a module it holds (a developer's build).
 */
export class PluginStartupCode {
  static readonly FILE_NAME = 'plugin-startup-code.js';

  private readonly numbers: Map<string, number>;
  private readonly modules: Array<{ id: string; filename: string; exports: unknown; loaded: boolean } | undefined> = [];

  private constructor(private readonly root: string, private readonly held: IPluginStartupCode) {
    this.numbers = new Map(held.files.map((file, number) => [path.join(root, file), number]));
  }

  /** `dist/plugin-startup-code.js`, in core's built output. */
  static defaultFile(): string {
    return path.join(__dirname, '..', '..', '..', PluginStartupCode.FILE_NAME);
  }

  /** The directory the files are named from: the project, four levels above core's `dist/plugin/host`. */
  static defaultRoot(): string {
    return path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
  }

  /** Serves the modules of `file` from now on; false, and nothing changes, when it is missing or out of date. */
  static install(file: string = PluginStartupCode.defaultFile(), root: string = PluginStartupCode.defaultRoot()): boolean {
    if (!fs.existsSync(file)) return false;
    const held = require(file) as IPluginStartupCode;
    delete require.cache[file];
    if (!PluginStartupCode.isCurrent(file, root, held.files)) {
      console.warn(`plugin-guest: ${PluginStartupCode.FILE_NAME} is older than the code it holds and is not used; run "npm run build:plugin-startup"`);
      return false;
    }
    new PluginStartupCode(root, held).serve();
    return true;
  }

  /** Whole seconds: an image layer keeps no finer time. */
  private static isCurrent(file: string, root: string, files: string[]): boolean {
    const seconds = (target: string) => Math.floor((fs.statSync(target, { throwIfNoEntry: false })?.mtimeMs ?? Infinity) / 1000);
    const written = seconds(file);
    return files.every((entry) => seconds(path.join(root, entry)) <= written);
  }

  private serve(): void {
    const extensions = (Module as any)._extensions as Record<string, (module: NodeJS.Module, filename: string) => void>;
    const fromDisk = extensions['.js'];
    extensions['.js'] = (module, filename) => {
      const number = this.numbers.get(filename);
      if (number === undefined) return fromDisk(module, filename);
      module.exports = this.load(number);
    };
  }

  private load(number: number): unknown {
    const known = this.modules[number];
    if (known) return known.exports;
    const filename = path.join(this.root, this.held.files[number]);
    // Loaded from its own file before this was installed: that one is the instance. (Not `loaded`: Node has only
    // just made it, and is asking for this module now.)
    const earlier = require.cache[filename];
    if (earlier?.loaded) return earlier.exports;

    const module = { id: filename, filename, exports: {} as unknown, loaded: false };
    this.modules[number] = module;
    const code = this.held.code[number]!;
    this.held.code[number] = undefined;
    try {
      code.call(module.exports, module.exports, this.requireFor(number, filename), module, filename, path.dirname(filename));
    } catch (error) {
      // As Node does: a module that threw is not kept, and asking again runs it again.
      this.modules[number] = undefined;
      this.held.code[number] = code;
      throw error;
    }
    module.loaded = true;
    return module.exports;
  }

  private requireFor(number: number, filename: string): NodeJS.Require {
    const links = this.held.links[number];
    let own: NodeJS.Require | undefined;
    // Made only for a module that asks for something outside this file: Node keeps a module object for each.
    const ordinary = () => (own ??= Module.createRequire(filename));
    const asked = (specifier: string) => {
      const link = links[specifier];
      if (link !== undefined) return this.load(link);
      return Module.isBuiltin(specifier) ? require(specifier) : ordinary()(specifier);
    };
    const resolve = Object.assign((specifier: string, options?: { paths?: string[] }) => ordinary().resolve(specifier, options), {
      paths: (specifier: string) => ordinary().resolve.paths(specifier),
    });
    return Object.assign(asked, { resolve, cache: require.cache, extensions: require.extensions, main: require.main }) as NodeJS.Require;
  }
}
