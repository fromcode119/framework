import path from 'node:path';
import { ISourceAlias } from './interfaces/source-alias.interface';
import { ISourceAliasInput } from './interfaces/source-alias-input.interface';

// ---------------------------------------------------------------------------------------------
// The ONE alias / stub / builtin map for every bundler that compiles the storefront client graph.
//
// Next (turbopack + webpack, `packages/frontend/next.config.js`) and the standalone runtime bundle
// (`packages/frontend/lib/bundling/frontend-runtime-vite-config.ts`) both read THESE lists and adapt them
// to their own option shape. A second, hand-copied list is what killed the previous islands attempt
// (docs/STOREFRONT-PERF-BASELINE.md, "islands step 2 — backed out"): the day the copies drift, the
// storefront ships server code or fails to build. Add an entry here, never in a bundler config.
// ---------------------------------------------------------------------------------------------

export class NextConfigAliases {
  static PRIVATE_PACKAGE_ALIASES: Array<[string, string]>;

  /** `@fromcode119/database/enums/<name>.enum` subpaths the SDK re-exports: pure, so every client graph takes them from source. */
  static readonly DATABASE_ENUMS: readonly string[] = ['sort-direction', 'aggregate-bucket-unit', 'aggregate-function'];

  /**
   * Package -> SOURCE tree aliases, so every bundler compiles `@fromcode119/*` from `packages/<pkg>/src`
   * (never a stale `dist`) and understands the typescript-multiple-inheritance package-private prefixes (`@core/x`) and the
   * frontend's own `@/`.
   *
   * Shape: `{ specifier, dir, entry }` maps the bare specifier to `dir/entry` and `specifier/<sub>` to
   * `dir/<sub>`; `{ specifier, file }` is an exact single-file mapping; `subpathsOnly: true` marks a
   * prefix that only ever appears with a subpath (`@core/…`, `@/…`).
   */
  static getSourceAliases(frontendDir: string): ISourceAlias[] {
    const src = (pkg: string) => path.resolve(frontendDir, '..', pkg, 'src');
    const alias = NextConfigAliases.sourceAlias;
    const publicPackages = [
      alias({ specifier: '@fromcode119/react', dir: src('react'), entry: 'index.ts' }),
      alias({ specifier: '@fromcode119/core', dir: src('core'), entry: 'index.ts' }),
      // The browser-safe core entry is a FILE beside index.ts, not a directory.
      alias({ specifier: '@fromcode119/core/client', file: path.join(src('core'), 'client.ts') }),
      alias({ specifier: '@fromcode119/sdk', dir: src('sdk'), entry: 'index.ts' }),
      alias({ specifier: '@fromcode119/document-plan', dir: src('document-plan'), entry: 'index.ts' }),
      // The two database modules the client graph legitimately needs (pure naming utilities); the
      // package itself stays a server-only stub (see getServerOnlyStubPackages).
      alias({ specifier: '@fromcode119/database/physical-table-name-utils', file: path.join(src('database'), 'physical-table-name-utils.ts') }),
      alias({ specifier: '@fromcode119/database/naming-strategy', file: path.join(src('database'), 'naming-strategy.ts') }),
      // Single-enum subpaths the SDK and core re-export instead of the whole package; pure, so the client
      // graph takes them from source even though both packages are otherwise server-only stubs.
      ...NextConfigAliases.DATABASE_ENUMS.map((name) => alias({ specifier: `@fromcode119/database/enums/${name}.enum`, file: path.join(src('database'), 'enums', `${name}.enum.ts`) })),
      alias({ specifier: '@fromcode119/scheduler/enums/schedule-type.enum', file: path.join(src('scheduler'), 'enums', 'schedule-type.enum.ts') }),
    ];
    const privatePrefixes = NextConfigAliases.PRIVATE_PACKAGE_ALIASES.map(([pkg, prefix]: [string, string]) =>
      alias({ specifier: prefix, dir: src(pkg), subpathsOnly: true }),
    );
    return [
      ...publicPackages,
      ...privatePrefixes,
      alias({ specifier: '@', dir: path.resolve(frontendDir), subpathsOnly: true }),
    ];
  }

  /**
   * One uniform alias record (every field present, empty when unused) so a TypeScript consumer of this
   * JS module sees ONE object type instead of a union of literal shapes.
   */
  static sourceAlias({ specifier, dir = '', entry = '', file = '', subpathsOnly = false }: ISourceAliasInput): ISourceAlias {
    return { specifier, dir, entry, file, subpathsOnly };
  }

  /**
   * Server-only packages the client graph must NEVER resolve for real: each bare specifier maps to the
   * no-op stub (`getServerOnlyStubFile`). `express` is defense-in-depth — BaseRouter (and any plugin
   * code) must never reach a browser bundle.
   */
  static getServerOnlyStubPackages() {
    return [
      '@fromcode119/database',
      '@fromcode119/media',
      '@fromcode119/cache',
      '@fromcode119/email',
      '@fromcode119/scheduler',
      '@fromcode119/marketplace-client',
      '@fromcode119/plugins',
      'express',
    ];
  }

  /** Where the browser stand-ins live: core, shared by both apps and the runtime build. One class per file. */
  static getBrowserStubsDir() {
    return path.resolve(__dirname, '..', 'packages', 'core', 'src', 'browser-stubs');
  }

  /**
   * The stand-in module each server-only package resolves to in a browser build: a barrel of empty
   * classes named exactly like the values core imports from that package (so every bundler resolves the
   * names; nothing calls them). `express` has no browser-compiled importer, so it takes the empty module.
   */
  static getServerOnlyStubFiles() {
    const stubs = NextConfigAliases.getBrowserStubsDir();
    const empty = NextConfigAliases.getEmptyModuleFile();
    return Object.fromEntries(NextConfigAliases.getServerOnlyStubPackages().map((pkg) => {
      const name = pkg.startsWith('@fromcode119/') ? pkg.slice('@fromcode119/'.length) : '';
      return [pkg, name ? path.resolve(stubs, name, 'index.ts') : empty];
    }));
  }

  /**
   * Node built-ins that core/src server-only code imports and a browser build must neutralise.
   * `false` = an empty module (webpack `resolve.fallback` semantics; the runtime build aliases it to
   * `getEmptyModuleFile`); a string = a replacement module (async_hooks needs a real
   * `AsyncLocalStorage` shape because `RequestContext` instantiates one at class-evaluation time).
   */
  static getNodeBuiltinFallbacks() {
    return {
      fs: false,
      path: false,
      os: false,
      crypto: false,
      url: false,
      util: false,
      module: false,
      'stream/promises': false,
      stream: false,
      zlib: false,
      net: false,
      tls: false,
      http: false,
      https: false,
      http2: false,
      child_process: false,
      worker_threads: false,
      async_hooks: path.resolve(NextConfigAliases.getBrowserStubsDir(), 'async-hooks', 'index.ts'),
    };
  }

  /** The empty module a `false` builtin fallback resolves to in a bundler with no `fallback` option. */
  static getEmptyModuleFile() {
    return path.resolve(NextConfigAliases.getBrowserStubsDir(), 'empty-module.ts');
  }

  /** `getSourceAliases` in turbopack `resolveAlias` shape (paths relative to the project dir). */
  static toTurbopackResolveAlias(aliases: ISourceAlias[], frontendDir: string): Record<string, string> {
    const rel = (target: string) => {
      const relative = path.relative(frontendDir, target).replace(/\\/g, '/');
      // `path.relative(dir, dir)` is '' — the frontend's own `@` prefix — which must render as `.`
      // (`'@/*': './*'`), not as `./` + `/*` = the malformed `.//*`.
      if (!relative) return '.';
      return relative.startsWith('.') ? relative : `./${relative}`;
    };
    const out: Record<string, string> = {};
    for (const alias of aliases) {
      if (alias.file) {
        out[alias.specifier] = rel(alias.file);
        continue;
      }
      if (!alias.subpathsOnly) out[alias.specifier] = rel(alias.dir);
      out[`${alias.specifier}/*`] = `${rel(alias.dir)}/*`;
    }
    return out;
  }

  /**
   * `getSourceAliases` in webpack `resolve.alias` shape.
   *
   * A `$`-anchored key is an EXACT match (single files, and the bare package -> its entry file). A
   * directory prefix is a PLAIN key: enhanced-resolve's AliasPlugin matches a plain key against the
   * request `name` and `name/<subpath>`. A key written with a trailing slash (`'@core/'`) only ever
   * matches `@core//x` — i.e. never — which is how the frontend's live `'@'` alias silently became inert
   * for one round. The exact key is emitted BEFORE the prefix key so the bare specifier resolves to the
   * entry file, not to the directory.
   */
  static toWebpackResolveAlias(aliases: ISourceAlias[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (const alias of aliases) {
      if (alias.file) {
        out[`${alias.specifier}$`] = alias.file;
        continue;
      }
      if (!alias.subpathsOnly) out[`${alias.specifier}$`] = path.join(alias.dir, alias.entry);
      out[alias.specifier] = alias.dir;
    }
    return out;
  }

  static uniqueByKey<T>(values: T[], getKey: (value: T) => string | null | undefined) {
    const seen = new Set<string>();
    const output: T[] = [];

    for (const value of values) {
      const key = getKey(value);
      if (!key || seen.has(key)) {
        continue;
      }

      seen.add(key);
      output.push(value);
    }

    return output;
  }
}

/**
 * Each typescript-multiple-inheritance-built package's PRIVATE alias for its own `src` (`@core/x` -> `packages/core/src/x`), as
 * `[package, prefix]`. `next` is `@nextjs` because `@next` is a real npm scope in node_modules. This
 * mirrors the frontend tsconfig `paths` (which the TYPE-checker needs and cannot read from here); the
 * bundlers read this list.
 */
NextConfigAliases.PRIVATE_PACKAGE_ALIASES = [
  ['core', '@core'], ['database', '@database'], ['react', '@react'], ['api', '@api'], ['auth', '@auth'],
  ['cache', '@cache'], ['marketplace-client', '@marketplace-client'], ['media', '@media'], ['email', '@email'],
  ['scheduler', '@scheduler'], ['plugins', '@plugins'], ['mcp', '@mcp'], ['sdk', '@sdk'], ['next', '@nextjs'],
  ['cli', '@cli'],
];
