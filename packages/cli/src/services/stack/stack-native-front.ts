import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import chalk from 'chalk';
import { StackLayout } from '@cli/services/stack/stack-layout';
import { StackPackageMounts } from '@cli/services/stack/stack-package-mounts';

/**
 * What `--frontend-server front` needs a worktree to have BUILT, made the way the image is made and in place, so the
 * stack mounts it over a released image: the direct server bundle, the native front's binary (the Dockerfile's own `storefront-front` stage, so
 * the same toolchain and `--locked`) and the translator's prelude (the image's own `template-renderer` run against the
 * worktree's sources, so a program that names a part the worktree added finds it). Neither is written by hand.
 *
 * The prelude reads every source the program reaches, not only the frontend's `lib`: a part that moved into a package
 * would otherwise be looked for in the image's older copy of that package and reported as untranslatable.
 */
export class StackNativeFront {
  static readonly BINARY = path.join('packages', 'frontend', 'dist-direct', 'storefront-server');
  static readonly PRELUDE = path.join('packages', 'frontend', 'dist-host', 'lyite-prelude');
  /**
   * The document program, translated together with the prelude: it names the prelude's parts by their place in the
   * source, so the image's own copy stops matching a prelude translated from a worktree that moved one.
   */
  static readonly DOCUMENT = path.join('packages', 'frontend', 'dist-host', 'lyite-document');
  /** The Node render host the front starts when a page needs Node, relative to the storefront app. */
  static readonly NODE_HOST = path.join('dist-host', 'theme-render-serve.cjs');
  /** The worktree's sources the prelude is translated from, relative to `packages/`. */
  private static readonly PRELUDE_SOURCES = [
    path.join('frontend', 'lib'), path.join('frontend', 'components'), path.join('frontend', 'lyite'), path.join('frontend', 'i18n'),
    path.join('document-plan', 'src'), path.join('core', 'src'), path.join('react', 'src'), path.join('sdk', 'src'),
  ];

  static prepare(framework: string, image: string): void {
    StackNativeFront.bundle(framework);
    StackNativeFront.assets(framework, image);
    StackNativeFront.binary(framework, image);
    StackNativeFront.prelude(framework, image);
  }

  /**
   * The direct server bundle beside the binary (a mounted `dist-direct` hides the image's own, so it is built too) and
   * the Node render host the front starts on demand (`StackNativeFront.NODE_HOST`, mounted over the image's copy).
   */
  private static bundle(framework: string): void {
    const frontend = path.join(framework, 'packages', 'frontend');
    const sources = ['direct', 'lib', 'app', 'components'].map((dir) => path.join(frontend, dir));
    const newest = Math.max(...sources.map((dir) => StackNativeFront.newest(dir)), StackNativeFront.newest(path.join(framework, 'packages', 'document-plan', 'src')));
    const built = [['dist-direct/server.cjs', 'build:frontend-direct'], [StackNativeFront.NODE_HOST, 'build:frontend-host']];
    for (const [output, script] of built) {
      const target = path.join(frontend, output);
      if (fs.existsSync(target) && newest <= fs.statSync(target).mtimeMs) continue;
      console.log(chalk.blue(`  Building ${output} (${script})`));
      execFileSync('npm', ['run', script], { cwd: framework, stdio: ['ignore', 'inherit', 'inherit'] });
    }
  }

  /**
   * The bundle's document assets (`npm run build:frontend-assets`), written inside the image the storefront runs as: the
   * layout CSS is read from the Next build the stack mounts (the worktree's, see StackNextBuild), the runtime script from the worktree's `public` and the bundle's
   * framework packages from the worktree's builds, as the storefront container sees them.
   */
  private static assets(framework: string, image: string): void {
    const frontend = path.join(framework, 'packages', 'frontend');
    const bundle = path.join(frontend, 'dist-direct', 'server.cjs');
    const target = path.join(frontend, 'dist-direct', 'document-assets.json');
    // Written again when the bundle or the runtime it names (`build:frontend-runtime`) is newer than the file.
    const runtime = path.join(frontend, 'public', 'fc-runtime', 'manifest.json');
    // The layout CSS comes from the Next build the storefront serves: the worktree's own when it has one (StackNextBuild).
    const next = path.join(frontend, '.next');
    const nextBuild = path.join(next, 'BUILD_ID');
    const inputs = [bundle, runtime, nextBuild].filter((file) => fs.existsSync(file)).map((file) => fs.statSync(file).mtimeMs);
    if (fs.existsSync(target) && Math.max(...inputs) <= fs.statSync(target).mtimeMs) return;
    console.log(chalk.blue('  Writing the document assets (build:frontend-assets, in the storefront image)'));
    const app = '/app/packages/frontend';
    const write = `require('./dist-direct/server.cjs').DirectFrontend.writeDocumentAssets(process.cwd())`;
    execFileSync('docker', [
      'run', '--rm', '--platform', StackNativeFront.platformOf(image), '--entrypoint', 'node', '-w', app,
      ...new StackPackageMounts(framework, StackLayout.of(framework)).mounts().flatMap((mount) => ['-v', mount]),
      '-v', `${path.join(frontend, 'dist-direct')}:${app}/dist-direct`, '-v', `${path.join(frontend, 'public')}:${app}/public`,
      ...(fs.existsSync(nextBuild) ? ['-v', `${next}:${app}/.next:ro`] : []),
      image, '-e', write,
    ], { stdio: ['ignore', 'inherit', 'inherit'] });
  }

  /** The platform of the image the stack runs: a release has one for Intel and one for Apple machines, and what is built here must start in it. */
  private static platformOf(image: string): string {
    return execFileSync('docker', ['image', 'inspect', '--format', '{{.Os}}/{{.Architecture}}', image], { stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
  }

  private static binary(framework: string, image: string): void {
    const target = path.join(framework, StackNativeFront.BINARY);
    const sources = path.join(framework, 'packages', 'storefront-server');
    if (fs.existsSync(target) && StackNativeFront.newest(sources) <= fs.statSync(target).mtimeMs) return;
    console.log(chalk.blue('  Building the native front (Dockerfile stage storefront-front)'));
    const tag = `fc-stack-front-${process.pid}`;
    const run = (args: string[]): string => execFileSync('docker', args, { cwd: framework, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
    try {
      run(['build', '--platform', StackNativeFront.platformOf(image), '--target', 'storefront-front', '-t', tag, '.']);
      const container = run(['create', '--platform', StackNativeFront.platformOf(image), tag]);
      try {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        run(['cp', `${container}:/out/storefront-server`, target]);
      } finally {
        run(['rm', container]);
      }
    } finally {
      try { run(['rmi', tag]); } catch { /* already gone */ }
      try { run(['builder', 'prune', '-f']); } catch { /* nothing to prune */ }
    }
  }

  private static prelude(framework: string, image: string): void {
    const out = path.join(framework, StackNativeFront.PRELUDE);
    const document = path.join(framework, StackNativeFront.DOCUMENT);
    const packages = path.join(framework, 'packages');
    const sources = StackNativeFront.PRELUDE_SOURCES.map((source) => path.join(packages, source));
    const markers = [path.join(out, 'prelude.json'), path.join(document, 'program.json')];
    const newest = Math.max(...sources.map((dir) => StackNativeFront.newest(dir)));
    if (markers.every((marker) => fs.existsSync(marker) && newest <= fs.statSync(marker).mtimeMs)) return;
    console.log(chalk.blue('  Translating the prelude and the document program (the image\'s template-renderer over this worktree)'));
    for (const dir of [out, document]) {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
    }
    // The worktree's own script, so the steps and the document entry it writes are the ones the image is built with.
    execFileSync('docker', [
      'run', '--rm', '--platform', StackNativeFront.platformOf(image), '--entrypoint', 'sh',
      ...sources.flatMap((source, index) => ['-v', `${source}:/app/packages/${StackNativeFront.PRELUDE_SOURCES[index].split(path.sep).join('/')}:ro`]),
      '-v', `${path.join(framework, 'package.json')}:/app/package.json:ro`,
      '-v', `${out}:/app/${StackNativeFront.PRELUDE.split(path.sep).join('/')}`,
      '-v', `${document}:/app/${StackNativeFront.DOCUMENT.split(path.sep).join('/')}`,
      image, '-c', 'cd /app && npm run -s build:frontend-lyite >&2',
    ], { stdio: ['ignore', 'inherit', 'inherit'] });
  }

  /** The latest modification time under `directory`. */
  static newest(directory: string): number {
    let latest = 0;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.name === 'target' || entry.name === 'node_modules') continue;
      latest = Math.max(latest, entry.isDirectory() ? StackNativeFront.newest(full) : fs.statSync(full).mtimeMs);
    }
    return latest;
  }
}
