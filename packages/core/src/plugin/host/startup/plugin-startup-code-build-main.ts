import { execFileSync } from 'child_process';
import fs from 'fs';
import Module from 'module';
import path from 'path';
import { ProcessEntry } from '@core/process/process-entry';
import { PluginStartupCode } from '@core/plugin/host/startup/plugin-startup-code';
import { PluginStartupCodeBuilder } from '@core/plugin/host/startup/plugin-startup-code-builder';

/**
 * `npm run build:plugin-startup`, after the packages are built. With `--names` it loads what was written, the way
 * a plugin's process does, and prints what each entry exports: the build compares that with the files themselves.
 */
@ProcessEntry.start('plugin-startup-code')
export class PluginStartupCodeBuildMain {
  private static readonly NAMES = '--names';

  static async main(argv: string[]): Promise<number> {
    const root = PluginStartupCode.defaultRoot();
    const entries = [path.join(__dirname, '..', 'plugin-guest-process.js'), ...PluginStartupCodeBuilder.ENTRIES];
    if (argv.includes(PluginStartupCodeBuildMain.NAMES)) {
      if (!PluginStartupCode.install()) throw new Error('the file just written was not accepted');
      process.stdout.write(PluginStartupCodeBuildMain.names(root, entries));
      return 0;
    }
    const target = PluginStartupCode.defaultFile();
    fs.rmSync(target, { force: true });
    const modules = await new PluginStartupCodeBuilder(root).write(target, entries);
    const served = execFileSync(process.execPath, [__filename, PluginStartupCodeBuildMain.NAMES], { encoding: 'utf8' });
    if (served !== PluginStartupCodeBuildMain.names(root, entries)) {
      fs.rmSync(target, { force: true });
      throw new Error('the entries export something else when loaded from the file');
    }
    console.log(`plugin startup code: ${modules} modules, ${Math.round(fs.statSync(target).size / 1024)} KB`);
    return 0;
  }

  private static names(root: string, entries: readonly string[]): string {
    const from = Module.createRequire(path.join(root, 'package.json'));
    return JSON.stringify(entries.map((entry) => Object.entries(from(entry)).map(([name, value]) => `${name}:${typeof value}:${typeof value === 'function' ? value.name : ''}`).sort()));
  }
}
