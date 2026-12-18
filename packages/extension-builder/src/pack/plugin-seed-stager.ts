import * as fs from 'fs';
import * as path from 'path';
import { BuildToolchain } from '@extension-builder/deps/build-toolchain';
import { BuildStepResult } from '@extension-builder/build-step-result';

/**
 * Puts a plugin's seed into its PACKED copy as JavaScript, and points the packed manifest at it.
 *
 * A plugin declares its seed as source (`"seeds": "seed.ts"`), and `PackCleaner` strips every `.ts`
 * from a package. So every packed plugin arrived without its seed: the runtime found no file, ran
 * nothing, and every site created on an installed platform started without the data its plugins
 * declare for a new site. A checkout still has the source, which is why it only ever showed in a
 * released install.
 *
 * Same arrangement as a theme's seed: compiled in the pack, the staged manifest names the artifact,
 * and the developer's checked-in manifest is never touched (framework#1394). Runs BEFORE cleaning.
 */
export class PluginSeedStager {
  static readonly STEP = 'plugin-seed-stager';

  private static readonly SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts'];

  static async stage(packDir: string): Promise<BuildStepResult> {
    const manifestPath = path.join(packDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) return BuildStepResult.skipped(PluginSeedStager.STEP, 'no manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const declared = String(manifest?.seeds ?? '').trim();
    if (!declared) return BuildStepResult.skipped(PluginSeedStager.STEP, 'the plugin declares no seed');
    const extension = path.extname(declared).toLowerCase();
    if (!PluginSeedStager.SOURCE_EXTENSIONS.includes(extension)) {
      return BuildStepResult.skipped(PluginSeedStager.STEP, `the seed is already ${extension || 'not a source file'}`);
    }
    const source = path.join(packDir, declared);
    if (!fs.existsSync(source)) return BuildStepResult.failure(PluginSeedStager.STEP, `the manifest names seed "${declared}", which does not exist`);

    const artifact = PluginSeedStager.artifactFor(declared);
    try {
      await PluginSeedStager.compile(packDir, source, path.join(packDir, artifact));
    } catch (error) {
      return BuildStepResult.failure(PluginSeedStager.STEP, String(error));
    }
    manifest.seeds = artifact;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    return BuildStepResult.ok(`${PluginSeedStager.STEP}: ${declared} -> ${artifact}`);
  }

  /** `seed.ts` -> `seed.js`, kept beside its source so a seed in a sub-folder stays there. */
  static artifactFor(declared: string): string {
    return declared.slice(0, declared.length - path.extname(declared).length) + '.js';
  }

  private static async compile(packDir: string, source: string, outfile: string): Promise<void> {
    const toolchain = new BuildToolchain();
    await toolchain.loadEsbuild().build({
      entryPoints: [source],
      absWorkingDir: packDir,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
      outfile,
      alias: toolchain.selfAlias(packDir),
      external: toolchain.nodeExternals(),
      plugins: [BuildToolchain.denyFrameworkInternals()],
      minify: false,
      logLevel: 'warning',
    });
  }
}
