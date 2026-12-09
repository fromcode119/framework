import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import chalk from 'chalk';

/**
 * What `--frontend-server front` needs a worktree to have BUILT, made the way the image is made and in place, so the
 * stack mounts it over a released image: the direct server bundle, the native front's binary (the Dockerfile's own `storefront-front` stage, so
 * the same toolchain and `--locked`) and the translator's prelude (the image's own `template-renderer` run against the
 * worktree's sources, so a program that names a part the worktree added finds it). Neither is written by hand.
 */
export class StackNativeFront {
  static readonly BINARY = path.join('packages', 'frontend', 'dist-direct', 'storefront-server');
  static readonly PRELUDE = path.join('packages', 'frontend', 'dist-host', 'lyite-prelude');
  private static readonly PLATFORM = 'linux/amd64';

  static prepare(framework: string, image: string): void {
    StackNativeFront.bundle(framework);
    StackNativeFront.binary(framework);
    StackNativeFront.prelude(framework, image);
  }

  /** The direct server bundle beside the binary: a mounted `dist-direct` hides the image's own, so it is built too. */
  private static bundle(framework: string): void {
    const frontend = path.join(framework, 'packages', 'frontend');
    const target = path.join(frontend, 'dist-direct', 'server.cjs');
    const sources = ['direct', 'lib', 'app', 'components'].map((dir) => path.join(frontend, dir));
    if (fs.existsSync(target) && Math.max(...sources.map((dir) => StackNativeFront.newest(dir))) <= fs.statSync(target).mtimeMs) return;
    console.log(chalk.blue('  Building the direct server bundle (build:frontend-direct)'));
    execFileSync('npm', ['run', 'build:frontend-direct'], { cwd: framework, stdio: ['ignore', 'inherit', 'inherit'] });
  }

  private static binary(framework: string): void {
    const target = path.join(framework, StackNativeFront.BINARY);
    const sources = path.join(framework, 'packages', 'storefront-server');
    if (fs.existsSync(target) && StackNativeFront.newest(sources) <= fs.statSync(target).mtimeMs) return;
    console.log(chalk.blue('  Building the native front (Dockerfile stage storefront-front)'));
    const tag = `fc-stack-front-${process.pid}`;
    const run = (args: string[]): string => execFileSync('docker', args, { cwd: framework, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
    try {
      run(['build', '--platform', StackNativeFront.PLATFORM, '--target', 'storefront-front', '-t', tag, '.']);
      const container = run(['create', '--platform', StackNativeFront.PLATFORM, tag]);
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
    const frontend = path.join(framework, 'packages', 'frontend');
    const sources = [path.join(frontend, 'lyite'), path.join(frontend, 'lib', 'ssr', 'program')];
    const marker = path.join(out, 'prelude.json');
    if (fs.existsSync(marker) && Math.max(...sources.map((dir) => StackNativeFront.newest(dir))) <= fs.statSync(marker).mtimeMs) return;
    console.log(chalk.blue('  Translating the prelude (the image\'s template-renderer over this worktree)'));
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    const app = '/app/packages/frontend';
    const script = `cd /app && ${app}/dist-host/template-renderer build ${app}/lyite/prelude.build.json --allow-problems >&2 && ${app}/dist-host/template-renderer image ${app}/dist-host/lyite-prelude/prelude.json >&2`;
    execFileSync('docker', [
      'run', '--rm', '--platform', StackNativeFront.PLATFORM, '--entrypoint', 'sh',
      '-v', `${path.join(frontend, 'lib')}:${app}/lib:ro`, '-v', `${path.join(frontend, 'lyite')}:${app}/lyite:ro`,
      '-v', `${out}:${app}/dist-host/lyite-prelude`, image, '-c', script,
    ], { stdio: ['ignore', 'inherit', 'inherit'] });
  }

  /** The latest modification time under `directory`. */
  private static newest(directory: string): number {
    let latest = 0;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.name === 'target' || entry.name === 'node_modules') continue;
      latest = Math.max(latest, entry.isDirectory() ? StackNativeFront.newest(full) : fs.statSync(full).mtimeMs);
    }
    return latest;
  }
}
