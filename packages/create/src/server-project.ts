import * as fs from 'fs';
import * as path from 'path';

/**
 * The project `npm create @fromcode119 <name>` writes by default: the framework run from its
 * published images, with nothing to install or build.
 *
 * It is the documented server install (docs/installation.md, Option 1) as a folder: the two compose
 * files of the release this package was published with, under `deploy/`, and a `compose.yaml` that
 * includes them with `deploy/` as their project directory. That is what keeps every host path the
 * topology mounts (`../data`, `../plugins`, …) inside the project folder instead of beside it, and
 * what lets a plain `docker compose up -d` work from the folder itself.
 */
export class ServerProject {
  /** `server/` is filled at build time from `deploy/` of the same checkout (see package.json). */
  private static readonly BUNDLED_FILES = ['docker-compose.full-stack.yml', 'docker-compose.images.yml'];

  static write(packageRoot: string, dest: string, projectName: string): void {
    const bundled = path.join(packageRoot, 'server');
    const version = `v${ServerProject.packageVersion(packageRoot)}`;
    const envExample = fs.readFileSync(path.join(bundled, 'env.example'), 'utf8');
    const address = ServerProject.address(envExample);

    fs.mkdirSync(path.join(dest, 'deploy'), { recursive: true });
    for (const file of ServerProject.BUNDLED_FILES) {
      fs.copyFileSync(path.join(bundled, file), path.join(dest, 'deploy', file));
    }
    fs.writeFileSync(path.join(dest, 'compose.yaml'), ServerProject.composeFile(projectName), 'utf8');
    fs.writeFileSync(path.join(dest, '.env'), ServerProject.envFile(envExample, version), 'utf8');
    fs.writeFileSync(path.join(dest, 'README.md'), ServerProject.readme(projectName, version, address), 'utf8');
    fs.writeFileSync(path.join(dest, '.gitignore'), ServerProject.gitignore(), 'utf8');

    console.log(`  ✓  ${projectName}/compose.yaml`);
    console.log(`  ✓  ${projectName}/deploy/  (Fromcode Framework ${version})`);
    console.log(`  ✓  ${projectName}/.env`);
    console.log('');
    console.log('Next steps:');
    console.log('');
    console.log(`  cd ${projectName}`);
    console.log('  docker compose up -d');
    console.log('');
    console.log(`  Then open ${address} — the setup wizard asks for the`);
    console.log('  database, your language and an administrator account.');
    console.log('');
  }

  /** The version the package was published at: the release whose images and compose files it carries. */
  private static packageVersion(packageRoot: string): string {
    const pkg = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
    return String(pkg.version);
  }

  private static composeFile(projectName: string): string {
    return [
      '# Fromcode Framework, run from its published images. Start it with `docker compose up -d`.',
      '# The topology itself is in deploy/; the version it runs is VERSION in .env.',
      `name: ${projectName}`,
      'include:',
      '  - path:',
      ...ServerProject.BUNDLED_FILES.map((file) => `      - deploy/${file}`),
      '    project_directory: deploy',
      '    env_file: .env',
      '',
    ].join('\n');
  }

  /**
   * The release's own `.env.example`, plus the version and — on a machine without journald — the
   * log driver. The bundled topology logs to journald, which exists only on a systemd host: on Docker
   * Desktop every container fails at creation without this line.
   */
  private static envFile(envExample: string, version: string): string {
    const lines = [
      envExample.trimEnd(),
      '',
      '# The Fromcode Framework version this project runs. To update, set a newer tag and run',
      '#   docker compose pull && docker compose up -d',
      `VERSION=${version}`,
    ];
    if (process.platform !== 'linux') {
      lines.push(
        '',
        '# This machine has no journald (the deployed default), so containers log through Docker itself.',
        'PLATFORM_LOG_DRIVER=local',
      );
    }
    return lines.join('\n') + '\n';
  }

  private static readme(projectName: string, version: string, address: string): string {
    return [
      `# ${projectName}`,
      '',
      `[Fromcode Framework](https://github.com/fromcode119/framework) ${version}, run from its published images.`,
      '',
      '```bash',
      'docker compose up -d',
      '```',
      '',
      `Then open ${address} and follow the setup wizard.`,
      '',
      '- `.env` — the port (`GATEWAY_PORT`), the version (`VERSION`) and the proxy settings. It holds no',
      '  credentials: the secrets are generated on first boot.',
      '- `deploy/` — the compose files of the release. Replace them with a newer release\'s when you update.',
      '- `data/`, `plugins/`, `themes/`, `public/uploads/`, `backups/` — created on first start; this is',
      '  your installation\'s state.',
      '',
      'Updating: set `VERSION` to a newer tag, then `docker compose pull && docker compose up -d`.',
      '',
      'Full guide: https://github.com/fromcode119/framework/blob/main/docs/installation.md',
      '',
    ].join('\n');
  }

  private static gitignore(): string {
    return ['.env', 'data/', 'storage/', 'public/uploads/', 'backups/', 'plugins/', 'themes/', 'appearance/', ''].join('\n');
  }

  /** Where the gateway answers on this machine, from the `GATEWAY_PORT` the release's `.env.example` sets. */
  private static address(envExample: string): string {
    const port = /^GATEWAY_PORT=(\d+)\s*$/m.exec(envExample)?.[1];
    return port && port !== '80' ? `http://localhost:${port}/` : 'http://localhost/';
  }
}
