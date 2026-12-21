import * as fs from 'fs';
import * as path from 'path';
import { GeneratedEnvFile } from './generated-env-file';

/**
 * The project `--local` writes: an app that runs the framework packages of a checkout on this
 * machine (`FROMCODE_WORKSPACE_ROOT`, or the checkout this scaffolder is part of) instead of
 * published images — for working on the framework itself.
 */
export class WorkspaceProject {
  static write(packageRoot: string, dest: string, projectName: string, workspaceRoot: string): void {
    const root = workspaceRoot.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const templateDir = path.join(packageRoot, 'template');

    WorkspaceProject.copyDir(templateDir, dest);
    // npm strips `.gitignore` from a published package, so the template carries it as `gitignore`.
    fs.renameSync(path.join(dest, 'gitignore'), path.join(dest, '.gitignore'));

    const pkg = {
      name: projectName,
      version: '0.1.0',
      description: `${projectName} — a Fromcode app`,
      private: true,
      scripts: WorkspaceProject.scripts(root),
      dependencies: {},
      devDependencies: { concurrently: '^8.2.2', 'http-proxy': '^1.18.1', typescript: '^5.3.3' },
    };
    fs.writeFileSync(path.join(dest, 'package.json'), JSON.stringify(pkg, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(dest, '.env'), GeneratedEnvFile.contents(dest, true), 'utf8');
    fs.writeFileSync(path.join(dest, 'README.md'), WorkspaceProject.readme(projectName, workspaceRoot), 'utf8');
    for (const dir of ['plugins', 'themes', 'data']) {
      fs.mkdirSync(path.join(dest, dir), { recursive: true });
      fs.writeFileSync(path.join(dest, dir, '.gitkeep'), '', 'utf8');
    }

    console.log(`  ✓  ${projectName}/package.json`);
    console.log(`  ✓  ${projectName}/.env  (edit JWT_SECRET before going live)`);
    console.log(`  ✓  ${projectName}/proxy.js`);
    console.log(`  ✓  ${projectName}/plugins/  themes/  data/`);
    console.log('');
    console.log('Next steps:');
    console.log('');
    console.log('  1. Install framework workspace dependencies (once):');
    console.log(`     cd ${workspaceRoot}`);
    console.log('     npm install');
    console.log('');
    console.log(`  2. cd ${projectName}`);
    console.log('  3. npm install');
    console.log('  4. npm run dev');
    console.log('');
    console.log('  Then open: http://localhost:3000/admin');
    console.log('');
  }

  private static copyDir(src: string, dst: string): void {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      const srcPath = path.join(src, entry.name);
      const dstPath = path.join(dst, entry.name);
      if (entry.isDirectory()) {
        WorkspaceProject.copyDir(srcPath, dstPath);
      } else {
        fs.copyFileSync(srcPath, dstPath);
      }
    }
  }

  private static scripts(root: string): Record<string, string> {
    const ws = `\${FROMCODE_WORKSPACE_ROOT:-${root}}`;
    const proxy = 'PROXY_PORT=${PROXY_PORT:-3000} API_PORT=${API_PORT:-4000} ADMIN_PORT=${ADMIN_PORT:-3001}';
    const proxyFull = `${proxy} FRONTEND_PORT=\${FRONTEND_PORT:-3002}`;
    const api = (cmd: string) => `FROMCODE_PROJECT_ROOT=\\"$PWD\\" PORT=\${API_PORT:-4000} npm run ${cmd} --prefix \\"${ws}/packages/api\\"`;
    const admin = (cmd: string) => `NEXT_PUBLIC_ADMIN_BASE_PATH=/admin PORT=\${ADMIN_PORT:-3001} npm run ${cmd} --prefix \\"${ws}/packages/admin\\"`;
    const web = (cmd: string) => `PORT=\${FRONTEND_PORT:-3002} npm run ${cmd} --prefix \\"${ws}/packages/frontend\\"`;
    const cli = (args: string) => `npm run fromcode --prefix "${ws}" -- ${args}`;
    const three = (cmd: string) => `concurrently -n proxy,api,admin -c white,cyan,green "${proxy} node proxy.js" "${api(cmd)}" "${admin(cmd)}"`;
    const four = (cmd: string) => `concurrently -n proxy,api,admin,web -c white,cyan,green,yellow "${proxyFull} node proxy.js" "${api(cmd)}" "${admin(cmd)}" "${web(cmd)}"`;
    const apiOnly = (cmd: string) => `FROMCODE_PROJECT_ROOT="$PWD" PORT=\${API_PORT:-4000} npm run ${cmd} --prefix "${ws}/packages/api"`;
    return {
      dev: three('dev'),
      'dev:full': four('dev'),
      'dev:api': apiOnly('dev'),
      start: three('start'),
      'start:full': four('start'),
      'start:api': apiOnly('start'),
      'plugin:build': cli('plugin build'),
      'plugin:dev': cli('plugin dev'),
      'theme:build': cli('theme build'),
      'theme:dev': cli('theme dev'),
      'db:migrate': cli('db:migrate'),
      'db:reset': cli('db:reset'),
    };
  }

  private static readme(projectName: string, workspaceRoot: string): string {
    return [
      `# ${projectName}`,
      '',
      'A Fromcode app wired to your local framework workspace (no npm registry required).',
      '',
      '## Getting started',
      '',
      '```bash',
      '# 1) Install framework workspace deps once',
      `cd ${workspaceRoot}`,
      'npm install',
      '',
      '# 2) Install app helper deps and run',
      `cd ${projectName}`,
      'npm install',
      'npm run dev',
      '```',
      '',
      'Then open http://localhost:3000/admin',
      '',
      'Use full app mode when needed:',
      '',
      '```bash',
      'npm run dev:full',
      '```',
      '',
      'Override the workspace location if needed:',
      '',
      '```bash',
      'FROMCODE_WORKSPACE_ROOT=/absolute/path/to/framework npm run dev',
      '```',
      '',
    ].join('\n');
  }
}
