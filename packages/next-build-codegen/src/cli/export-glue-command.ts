import { ExportGlueGenerator } from '../export-glue-generator';
import { NextorCommand } from './next-build-codegen-command';

/**
 * `next-build-codegen export-glue <outFile> <spec> [<spec> …]` — emit a module of named exports for an alias.
 *
 * A spec is `<module>#<Class>` (re-export the class) or `<module>#<Class>.<member>=<name>` (export a static
 * member under the name an importer asks for). The paths are arguments, never baked in.
 */
export class ExportGlueCommand extends NextorCommand {
  readonly summary = 'Emit a module of named exports <outFile> <module>#<Class>[.<member>=<name>]…';

  run(argv: string[]): number {
    const [outFile, ...specs] = argv;
    if (!outFile || !specs.length) {
      console.error('usage: next-build-codegen export-glue <outFile> <module>#<Class>[.<member>=<name>] [...]');
      return 2;
    }
    try {
      ExportGlueGenerator.write(outFile, specs);
    } catch (error) {
      console.error(String((error as Error).message));
      return 2;
    }
    return 0;
  }
}
