/** What `PluginStartupCodeBuilder` writes and `PluginStartupCode` runs: module `i` is `files[i]`, `links[i]`, `code[i]`. */
export interface IPluginStartupCode {
  /** Each module's own file, relative to the project root. */
  files: string[];
  /** What each module asks `require` for, by the number of the module that answers. */
  links: Array<Record<string, number>>;
  /** Each module's code as Node's own wrapper function; dropped once it has run. */
  code: Array<((exports: unknown, require: NodeJS.Require, module: unknown, filename: string, dirname: string) => void) | undefined>;
}
