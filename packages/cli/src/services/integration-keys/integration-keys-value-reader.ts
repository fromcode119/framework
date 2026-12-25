import os from 'os';
import path from 'path';
import dotenv from 'dotenv';
import fs from 'fs-extra';
import { IIntegrationKeysEntry } from '@cli/services/integration-keys/interfaces/integration-keys-entry.interface';

/**
 * Reads the values a keys file points at. Every message names the file and the place in it, never what
 * was found there.
 */
export class IntegrationKeysValueReader {
  /** `root` is the folder the person named on the command line; a keys file cannot widen it. */
  constructor(private readonly directory: string, private readonly root: string) {}

  read(value: IIntegrationKeysEntry['values'][string], asBase64 = false): string | number | boolean {
    if (value === null || value === undefined) throw new Error('a value is empty in the keys file');
    if (typeof value !== 'object') return value;
    if (!value.file) throw new Error('a value names no "file"');
    const file = this.locate(value.file);
    if (value.env) return IntegrationKeysValueReader.present(dotenv.parse(fs.readFileSync(file))[value.env], `${value.env} in ${file}`);
    if (value.json) return IntegrationKeysValueReader.present(IntegrationKeysValueReader.place(file, value.json), `${value.json} in ${file}`);
    return IntegrationKeysValueReader.present(asBase64 ? fs.readFileSync(file).toString('base64') : fs.readFileSync(file, 'utf8').trim(), file);
  }

  /** The API token opens the whole console, so a file others on this machine can read is refused. */
  readAccessKey(name: string): string {
    const file = this.locate(name);
    if (process.platform !== 'win32' && (fs.statSync(file).mode & 0o077) !== 0) throw new Error(`${file} can be read by other accounts on this machine. Run: chmod 600 "${file}"`);
    return IntegrationKeysValueReader.present(fs.readFileSync(file, 'utf8').trim(), file);
  }

  /**
   * A file inside the folder the person named. Nothing else on the machine, also not through a link: a
   * keys file somebody sent must not be able to send any file out. The path that was checked is the one read.
   */
  private locate(name: string): string {
    const file = path.resolve(this.directory, name);
    if (!fs.existsSync(file)) throw new Error(`${file} does not exist`);
    const real = fs.realpathSync.native(file);
    const root = fs.realpathSync.native(this.root);
    if (IntegrationKeysValueReader.holds(root, fs.realpathSync.native(os.homedir())) || root === path.parse(root).root) {
      throw new Error(`${this.root} holds far more than keys. Put the keys in a folder of their own`);
    }
    const inside = path.relative(root, real);
    if (!IntegrationKeysValueReader.holds(root, real)) throw new Error(`${file} is outside ${this.root}. For keys several sites share, name the folder holding them all and pick the site with --only`);
    if (inside.split(path.sep).some((part) => part.startsWith('.'))) throw new Error(`${file} is a hidden file, or in a hidden folder`);
    return real;
  }

  /** Whether `target` is `folder` itself or anywhere inside it. Both are real paths. */
  private static holds(folder: string, target: string): boolean {
    const way = path.relative(folder, target);
    return way !== '..' && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way);
  }

  private static place(file: string, place: string): string {
    let found: any;
    try {
      found = fs.readJsonSync(file);
    } catch {
      throw new Error(`${file} is not valid JSON`);
    }
    for (const step of place.split('.')) found = found?.[step];
    return found === undefined || found === null || typeof found === 'object' ? '' : String(found);
  }

  private static present(value: string | undefined, where: string): string {
    if (!value) throw new Error(`${where} is empty or missing`);
    return value;
  }
}
