import { execFile, spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { NativeProgramRoot } from '@fromcode119/core/process';
import path from 'node:path';
import { ThemeSsrBundles } from '../theme-ssr-bundles';
import { ThemeSsrGeneration } from '../theme-ssr-generation';
import { ProgramTranslationBudget } from './program-translation-budget';
import { ProgramProblems } from './program-problems';
import { ProgramNativeReport } from './program-native-report';
import { TemplateRenderHost } from '../template/template-render-host';
import { IPluginProvisions } from '../../../interfaces/plugin-provisions.interface';

/**
 * Translates one generation's theme and plugin server bundles into the program the native renderer runs.
 *
 * The framework's own part of the world (`ProgramWorld`, the SDK) is translated once, when the framework is
 * built, into the prelude (`dist-host/lyite-prelude/`). Each generation is translated against it, so only the
 * bundles are read, by the native renderer's own binary (`template-renderer build`), in a process of its own that
 * ends with it. One
 * translation runs at a time. The program is kept on disk for the generation's token, so a restart reuses it.
 */
export class ProgramTranslation {
  /** The prelude, shipped with the storefront build. The translator is the native renderer's own binary. */
  static readonly PRELUDE = path.join('dist-host', 'lyite-prelude', 'prelude.json');
  /** The module the prelude exposes for a generation's program to call. */
  static readonly WORLD = '@/lib/ssr/program/program-world';
  static readonly DOCUMENT = '@/lib/ssr/program/program-document';
  private static readonly TIMEOUT_MS = 120_000;
  private static readonly INDEX_TIMEOUT_MS = 30_000;
  /** The translator's exit code when it passed its memory limit and stopped itself. */
  private static readonly OUT_OF_MEMORY_EXIT = 3;
  /** What `run` answers when the translator did not run to an exit: it could not be started, or was killed. */
  private static readonly NOT_RUN = -1;
  /**
   * How much more memory than the failed attempt had a signature must be offered before it is tried again.
   * A translation that ran out of memory at one limit fails the same way at the same limit, and each attempt
   * grows to the limit and is thrown away.
   */
  private static readonly RETRY_MARGIN_MB = 32;
  /** By signature: the limit a translation ran out of memory at. */
  private static readonly outOfMemoryAt = new Map<string, number>();
  /** The signatures whose lack of free memory was already reported. */
  private static readonly lackReported = new Set<string>();
  /**
   * Translations waiting for the one running, with the size of each program. They run one at a time, the largest
   * first: the largest program needs the most memory, and the most is free before the others are resident.
   */
  private static readonly waiting: Array<{ size: number; start: () => void }> = [];
  private static busy = false;

  static available(frontendDir: string): boolean {
    return existsSync(path.join(frontendDir, TemplateRenderHost.PROGRAM)) && existsSync(path.join(frontendDir, ProgramTranslation.PRELUDE));
  }

  /** The program file of the generation, translated now unless an earlier translation left it. Null when it failed. */
  static programFor(
    generation: ThemeSsrGeneration,
    frontendDir: string,
    pluginsWithBundles: string[],
    provisions: () => Promise<IPluginProvisions | null> = () => Promise.resolve(null),
  ): Promise<string | null> {
    const root = ProgramTranslation.ownedRoot();
    if (!root) return Promise.resolve(null);
    const dir = path.join(root, generation.token);
    const program = path.join(dir, 'program.json');
    // A program kept from before its problems were written beside it is translated again, so it has a list.
    if (existsSync(program) && ProgramProblems.read(dir)) return ProgramTranslation.withAbsoluteLink(frontendDir, program).then(() => program);
    const size = pluginsWithBundles.filter((slug) => generation.pluginSlugs.has(slug)).length;
    return ProgramTranslation.enqueue(size, async () => ProgramTranslation.translate(generation, frontendDir, pluginsWithBundles, dir, await provisions()));
  }

  /** The generation's translated program when an earlier translation left one (and its problem list), else null. Never starts one. */
  static keptProgram(generation: ThemeSsrGeneration): string | null {
    const root = ProgramTranslation.ownedRoot();
    if (!root) return null;
    const dir = path.join(root, generation.token);
    const program = path.join(dir, 'program.json');
    return existsSync(program) && ProgramProblems.read(dir) ? program : null;
  }

  /** Whether the generation's last translation stopped for want of memory, and has not been tried again since. */
  static ranOutOfMemory(generation: ThemeSsrGeneration): boolean {
    return ProgramTranslation.outOfMemoryAt.has(generation.signature);
  }

  private static enqueue<T>(size: number, task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      ProgramTranslation.waiting.push({
        size,
        start: () => {
          void task().then(resolve, reject).finally(() => {
            ProgramTranslation.busy = false;
            ProgramTranslation.startNext();
          });
        },
      });
      ProgramTranslation.startNext();
    });
  }

  private static startNext(): void {
    if (ProgramTranslation.busy || !ProgramTranslation.waiting.length) return;
    let largest = 0;
    ProgramTranslation.waiting.forEach((entry, index) => {
      if (entry.size > ProgramTranslation.waiting[largest].size) largest = index;
    });
    const [next] = ProgramTranslation.waiting.splice(largest, 1);
    ProgramTranslation.busy = true;
    next.start();
  }

  /**
   * What the translator could not translate in this generation's program: empty when it translated all of
   * it, null while it has not been translated (or its translation failed).
   */
  static problemsOf(generation: ThemeSsrGeneration): string[] | null {
    const root = ProgramTranslation.ownedRoot();
    return root ? ProgramProblems.read(path.join(root, generation.token)) : null;
  }

  /**
   * `provisions` (what each plugin provides) is written into the program, which then loads a plugin when a page
   * needs it; without it the program loads every plugin with its world.
   */
  private static async translate(generation: ThemeSsrGeneration, frontendDir: string, pluginsWithBundles: string[], dir: string, provisions: IPluginProvisions | null): Promise<string | null> {
    // Written beside the final place and moved there whole, so a half-written program is never loaded.
    const work = `${dir}.${process.pid}.work`;
    rmSync(work, { recursive: true, force: true });
    mkdirSync(work, { recursive: true });
    const frameworkRoot = path.resolve(frontendDir, '..', '..');
    const plugins = pluginsWithBundles.filter((slug) => generation.pluginSlugs.has(slug));
    const imports = [
      `  theme: () => import(${JSON.stringify(ThemeSsrBundles.themeEntry(generation.themeSlug))}),`,
      '  plugins: {',
      ...plugins.map((slug) => `    ${JSON.stringify(slug)}: { load: () => import(${JSON.stringify(ThemeSsrBundles.pluginEntry(slug))}) },`),
      '  },',
      `  provisions: ${JSON.stringify(provisions)},`,
    ];
    writeFileSync(path.join(work, 'entry.ts'), [
      `import { ProgramWorld } from '${ProgramTranslation.WORLD}';`,
      'const IMPORTS = {', ...imports, '};',
      'export function page(request: any): Promise<unknown> {',
      '  return ProgramWorld.render(request, IMPORTS);',
      '}',
      // What each plugin provides, measured by a guest that answers this alone: how the native front learns it for a
      // program translated without that index (see `ProgramWorld.probe`).
      'export function probe(request: any): Promise<unknown> {',
      '  return ProgramWorld.probe(request, IMPORTS);',
      '}',
      '',
    ].join('\n'));
    // The document around the page, in the same program: the page's markup parts go in with the plan, the HTML comes out.
    writeFileSync(path.join(work, 'document.ts'), `import { ProgramDocument } from '${ProgramTranslation.DOCUMENT}';\nexport function document(request: any): string {\n  return ProgramDocument.render(request);\n}\n`);
    // Only the bundles are opened: what the prelude exposes is never resolved, and no type library is read.
    writeFileSync(path.join(work, 'tsconfig.json'), JSON.stringify({
      compilerOptions: {
        module: 'esnext', moduleResolution: 'bundler', target: 'esnext', allowJs: true, jsx: 'react-jsx', skipLibCheck: true,
        resolveJsonModule: true, noLib: true, types: [], baseUrl: frameworkRoot, paths: { '*': [path.join(frameworkRoot, 'node_modules', '*')] },
      },
      include: [path.join(work, 'entry.ts'), path.join(work, 'document.ts')],
    }));
    writeFileSync(path.join(work, 'build.json'), JSON.stringify({
      tsconfig: 'tsconfig.json',
      root: ProgramTranslation.commonRoot([frameworkRoot, path.dirname(ThemeSsrBundles.themeEntry(generation.themeSlug)), ...plugins.map((slug) => path.dirname(ThemeSsrBundles.pluginEntry(slug)))]),
      entries: [{ file: 'entry.ts', export: 'page' }, { file: 'entry.ts', export: 'probe' }, { file: 'document.ts', export: 'document' }],
      link: path.join(frontendDir, ProgramTranslation.PRELUDE),
      out: 'program.json',
    }));
    // Translations run one at a time (the queue in `programFor`), each with what the container has free now.
    const limitMb = ProgramTranslationBudget.limitMb();
    const failedAt = ProgramTranslation.outOfMemoryAt.get(generation.signature);
    if (limitMb === null || (failedAt !== undefined && limitMb < failedAt + ProgramTranslation.RETRY_MARGIN_MB)) {
      // Not tried again until there is room: reported once, then the generation renders in Node without a new attempt.
      if (limitMb === null && !ProgramTranslation.lackReported.has(generation.signature)) {
        ProgramTranslation.lackReported.add(generation.signature);
        console.warn(`[frontend] native program for ${generation.signature} not translated: too little memory is free for the translator`);
      }
      ProgramNativeReport.translationFailed(generation.token, limitMb === null ? 'too little memory free to translate' : `translator ran out of memory at ${failedAt} MiB`);
      rmSync(work, { recursive: true, force: true });
      return null;
    }
    ProgramTranslation.lackReported.delete(generation.signature);
    const started = Date.now();
    const result = await ProgramTranslation.run(frontendDir, work, generation, limitMb);
    if (result !== 0) {
      if (result === ProgramTranslation.OUT_OF_MEMORY_EXIT) ProgramTranslation.outOfMemoryAt.set(generation.signature, limitMb);
      rmSync(work, { recursive: true, force: true });
      return null;
    }
    ProgramTranslation.outOfMemoryAt.delete(generation.signature);
    rmSync(dir, { recursive: true, force: true });
    renameSync(work, dir);
    console.info(`[frontend] native program for ${generation.signature} translated in ${Date.now() - started} ms`);
    const program = path.join(dir, 'program.json');
    await ProgramTranslation.withAbsoluteLink(frontendDir, program, true);
    return program;
  }

  /**
   * The translator writes the prelude's place as a path relative to the program, so a program only runs from a
   * directory at the depth it was made in. A native guest reads its own copy, in a directory of its own, where
   * that path leads nowhere: the link is made absolute (and the index rewritten for the changed program) once,
   * here, so the program runs wherever it is copied to. Idempotent.
   */
  private static async withAbsoluteLink(frontendDir: string, program: string, forceIndex = false): Promise<void> {
    const wanted = path.join(frontendDir, ProgramTranslation.PRELUDE);
    const text = readFileSync(program, 'utf8');
    // Replaced in the text, not through JSON.parse and stringify: a program holds numbers a double cannot keep exactly.
    const current = /"link":"((?:[^"\\]|\\.)*)"/.exec(text);
    if (current && current[1] !== JSON.stringify(wanted).slice(1, -1)) {
      writeFileSync(program, text.slice(0, current.index) + `"link":${JSON.stringify(wanted)}` + text.slice(current.index + current[0].length));
    } else if (!forceIndex) return;
    await ProgramTranslation.writeIndex(frontendDir, program);
  }

  /**
   * The index of where each declaration sits, written beside the program, so the process that serves it maps the
   * index instead of building it in its own memory. Without it the program still runs: the index is then made in
   * memory, so a failure here is reported and nothing more.
   */
  private static writeIndex(frontendDir: string, program: string): Promise<void> {
    return new Promise((resolve) => {
      execFile(path.join(frontendDir, TemplateRenderHost.PROGRAM), ['image', program], { timeout: ProgramTranslation.INDEX_TIMEOUT_MS }, (error, _stdout, stderr) => {
        if (error) console.warn(`[frontend] native program index not written for ${program}: ${(stderr || error.message).trim().slice(0, 300)}`);
        resolve();
      });
    });
  }

  /**
   * The translator, as its own process (answering its exit code): what it parses is gone when it exits. Code it cannot translate is
   * written as code that fails the render if reached, and listed (`ProgramProblems`): a program with a list
   * is still compared with Node's pages, but never served in their place.
   */
  private static run(frontendDir: string, work: string, generation: ThemeSsrGeneration, limitMb: number): Promise<number> {
    const signature = generation.signature;
    return new Promise((resolve) => {
      const child = spawn(path.join(frontendDir, TemplateRenderHost.PROGRAM), ['build', path.join(work, 'build.json'), '--allow-problems', '--max-memory', String(limitMb)], {
        cwd: work,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const output: string[] = [];
      const printed: string[] = [];
      child.stdout.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        output.push(text);
        printed.push(text);
      });
      child.stderr.on('data', (chunk: Buffer) => output.push(chunk.toString('utf8')));
      const timer = setTimeout(() => child.kill('SIGKILL'), ProgramTranslation.TIMEOUT_MS);
      child.on('error', (error) => {
        ProgramNativeReport.translationFailed(generation.token, error.message);
        resolve(ProgramTranslation.NOT_RUN);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        const text = output.join('').trim();
        const translated = code === 0 && existsSync(path.join(work, 'program.json'));
        if (!translated) {
          console.warn(`[frontend] native program for ${signature} not translated (exit ${code}): ${text.slice(-2000)}`);
          ProgramNativeReport.translationFailed(generation.token, ProgramTranslation.lastLine(text) || `exit ${code}`);
          resolve(code || ProgramTranslation.NOT_RUN);
          return;
        }
        const problems = ProgramProblems.parse(printed.join(''));
        ProgramProblems.write(work, problems);
        if (problems.length) console.info(`[frontend] native program for ${signature}: ${problems.length} part(s) lyite.js cannot run, so native does not serve it: ${problems.slice(0, 5).join(' | ')}`);
        resolve(0);
      });
    });
  }

  /**
   * This process's own directory for programs: a program found there is run, so nobody else may have put it
   * there. Created traversable but not listable or writable by other users (the native renderer runs as one of
   * them and reads the program by its path), and refused when it is a link, belongs to another user, or is
   * writable by one. Null when it is refused, and pages render in the Node world.
   */
  private static ownedRoot(): string | null {
    const root = NativeProgramRoot.path();
    mkdirSync(root, { recursive: true, mode: 0o711 });
    const stat = lstatSync(root);
    const owned = stat.isDirectory() && !stat.isSymbolicLink() && stat.uid === (process.getuid?.() ?? stat.uid) && (stat.mode & 0o022) === 0;
    if (!owned) console.warn(`[frontend] native programs not used: ${root} is not this process's own directory`);
    return owned ? root : null;
  }

  /** The translator's last words, which say why it stopped. */
  private static lastLine(text: string): string {
    return text.split('\n').map((line) => line.trim()).filter(Boolean).pop()?.slice(0, 300) ?? '';
  }

  /** The deepest directory holding every one of these directories: the root module ids are written relative to. */
  private static commonRoot(dirs: string[]): string {
    const parts = dirs.map((dir) => path.resolve(dir).split(path.sep));
    const common: string[] = [];
    for (let i = 0; parts.every((p) => i < p.length && p[i] === parts[0][i]); i += 1) common.push(parts[0][i]);
    return common.join(path.sep) || path.sep;
  }
}
