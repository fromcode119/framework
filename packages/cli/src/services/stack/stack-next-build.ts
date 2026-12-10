import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import chalk from 'chalk';
import { StackNativeFront } from '@cli/services/stack/stack-native-front';

/**
 * The worktree's own Next build of the storefront, for a `--built-storefront` stack.
 *
 * The stack mounts the worktree's compiled packages over a released image. Without this the storefront kept the IMAGE's
 * `.next`, built from the release's sources, so Next mode served the release's document route beside the worktree's
 * packages: never the code under test, and after the document logic moved into a package, a 500 on every page. Built
 * here, the stack mounts it (`StackPlan` mounts a `.next` that exists) and Next serves the worktree's sources, so a Next
 * baseline is taken from the same code as the change it is compared with. Built again only when a source is newer.
 */
export class StackNextBuild {
  static readonly OUTPUT = path.join('packages', 'frontend', '.next');
  /** What the storefront's Next build compiles, relative to `packages/`: the app and the packages it aliases to source. */
  private static readonly SOURCES = [
    path.join('frontend', 'app'), path.join('frontend', 'lib'), path.join('frontend', 'components'),
    path.join('document-plan', 'src'), path.join('core', 'src'), path.join('react', 'src'), path.join('sdk', 'src'),
  ];
  /** Next writes this last, so its time is the build's. */
  private static readonly MARKER = 'BUILD_ID';

  static prepare(framework: string): void {
    const marker = path.join(framework, StackNextBuild.OUTPUT, StackNextBuild.MARKER);
    const sources = StackNextBuild.SOURCES.map((source) => path.join(framework, 'packages', source)).filter((dir) => fs.existsSync(dir));
    if (fs.existsSync(marker) && Math.max(...sources.map((dir) => StackNativeFront.newest(dir))) <= fs.statSync(marker).mtimeMs) return;
    console.log(chalk.blue('  Building the storefront\'s Next build (build:frontend)'));
    execFileSync('npm', ['run', 'build:frontend'], { cwd: framework, stdio: ['ignore', 'inherit', 'inherit'] });
  }
}
