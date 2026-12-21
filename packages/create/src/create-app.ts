#!/usr/bin/env node
import * as fs from 'fs';
import * as path from 'path';
import { ServerProject } from './server-project';
import { WorkspaceProject } from './workspace-project';

/**
 * The `create-fromcode` bin (`npm create @fromcode119 <name>`): writes a new Fromcode project into
 * a fresh directory.
 *
 * By default the project runs the framework from its published images — nothing to install or build,
 * which is what someone trying the framework for the first time needs. `--local` writes an app wired
 * to a framework checkout on this machine instead, for working on the framework itself.
 */
export class CreateApp {
  /** This package's root: `dist/index.js` sits one level below it. */
  private static get packageRoot(): string {
    return path.resolve(__dirname, '..');
  }

  /** Process entry: scaffold a new project into `./<project-name>`. */
  static main(): void {
    const rawArgs = process.argv.slice(2);
    const localMode = rawArgs.includes('--local');
    const args = rawArgs.filter(a => !a.startsWith('--'));

    const projectName = args[0];
    if (!projectName) {
      console.error('Usage: npm create @fromcode119@latest <project-name> [-- --local]');
      console.error('');
      console.error('  Creates a new Fromcode Framework project that runs from the published images');
      console.error('  (Docker required).');
      console.error('');
      console.error('  --local   Wire the project to a framework checkout on this machine instead.');
      process.exit(1);
    }

    if (!/^[a-z0-9][a-z0-9-]*$/.test(projectName)) {
      console.error(`Invalid project name "${projectName}". Use lowercase letters, numbers and hyphens.`);
      process.exit(1);
    }

    const dest = path.resolve(process.cwd(), projectName);
    if (fs.existsSync(dest)) {
      console.error(`Directory "${projectName}" already exists.`);
      process.exit(1);
    }

    console.log(`\nCreating Fromcode project in ./${projectName} ...\n`);
    fs.mkdirSync(dest, { recursive: true });

    if (localMode) {
      // ATLANTIS_WORKSPACE_ROOT is the release-named spelling this variable briefly had; still honoured.
      const explicitRoot = process.env.FROMCODE_WORKSPACE_ROOT || process.env.ATLANTIS_WORKSPACE_ROOT;
      const workspaceRoot = explicitRoot
        ? path.resolve(explicitRoot)
        : path.resolve(CreateApp.packageRoot, '..', '..');
      WorkspaceProject.write(CreateApp.packageRoot, dest, projectName, workspaceRoot);
    } else {
      ServerProject.write(CreateApp.packageRoot, dest, projectName);
    }
  }

  /**
   * Runs on class initialisation.
   *
   * A bare `CreateApp.main()` after the class would be a module-level call, which this codebase
   * does not allow in an entry file. `ProcessEntry` is the framework's decorator for exactly
   * this, but importing it here pulls the whole of core into a standalone binary — measured at
   * 1.66 MB against 3.7 KB — so the entry stays dependency-free and self-starts instead.
   */
  static {
    CreateApp.main();
  }
}
