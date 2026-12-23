import fs from 'fs';
import path from 'path';
import { ProjectPaths } from '@core/config/paths';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { IOwnCopyContents } from '@core/tenant/own-copy/interfaces/own-copy-contents.interface';

/** `data/own-copy.json`: written into a package when it is built, read on the server it is unpacked on. */
export class OwnCopyContents {
  static readonly FILE = 'own-copy.json';

  /** What this installation was unpacked with, or null for one installed any other way. */
  static read(root: string = ProjectPaths.getProjectRoot()): IOwnCopyContents | null {
    const file = OwnCopyContents.pathIn(root);
    if (!fs.existsSync(file)) return null;
    const stored = CoercionUtils.toObject(JSON.parse(fs.readFileSync(file, 'utf8')));
    return {
      plugins: Array.isArray(stored.plugins) ? stored.plugins.map((slug) => CoercionUtils.toString(slug)) : [],
      host: CoercionUtils.toString(stored.host), archive: CoercionUtils.toString(stored.archive),
      passphrase: CoercionUtils.toString(stored.passphrase), pluginsOn: stored.pluginsOn === true,
    };
  }

  static write(contents: IOwnCopyContents, root: string = ProjectPaths.getProjectRoot()): void {
    const file = OwnCopyContents.pathIn(root);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(contents, null, 2)}\n`, { mode: 0o600 });
  }

  private static pathIn(root: string): string {
    return path.join(root, 'data', OwnCopyContents.FILE);
  }
}
