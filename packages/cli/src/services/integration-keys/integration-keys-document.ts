import path from 'path';
import fs from 'fs-extra';
import { IIntegrationKeysFile } from '@cli/services/integration-keys/interfaces/integration-keys-file.interface';

/** One `integrations.json` on disk: found, read, and refused with a plain reason when it is not usable. */
export class IntegrationKeysDocument {
  static readonly NAME = 'integrations.json';
  private static readonly LOCAL_HOSTS = /^(([a-z0-9-]+\.)*localhost|127\.\d+\.\d+\.\d+|\[::1\])$/;

  private constructor(readonly location: string, readonly content: IIntegrationKeysFile, readonly root: string) {}

  get directory(): string {
    return path.dirname(this.location);
  }

  /**
   * The file itself, or every keys file under a folder, one folder deep per site; `only` picks one of
   * those folders. The folder named here is also the only place the values may be read from.
   */
  static find(target: string, only = ''): IntegrationKeysDocument[] {
    const start = path.resolve(target);
    if (!fs.existsSync(start)) throw new Error(`${start} does not exist.`);
    if (fs.statSync(start).isFile()) return [IntegrationKeysDocument.read(start, path.dirname(start))];
    const folders = fs.readdirSync(start, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => path.join(start, entry.name)).sort();
    const wanted = only ? folders.filter((folder) => path.basename(folder) === only) : [start, ...folders];
    const found = wanted.map((folder) => path.join(folder, IntegrationKeysDocument.NAME)).filter((file) => fs.existsSync(file));
    if (!found.length) throw new Error(`No ${IntegrationKeysDocument.NAME} in ${only ? path.join(start, only) : `${start} or in the folders directly inside it`}.`);
    return found.map((file) => IntegrationKeysDocument.read(file, start));
  }

  static read(location: string, root: string): IntegrationKeysDocument {
    let content: IIntegrationKeysFile;
    try {
      content = fs.readJsonSync(location);
    } catch {
      throw new Error(`${location} is not valid JSON.`);
    }
    if (!content?.api) throw new Error(`${location} names no "api" (the platform's address).`);
    IntegrationKeysDocument.requireSafeAddress(location, content.api);
    if (!Array.isArray(content.integrations) || !content.integrations.length) throw new Error(`${location} lists no "integrations".`);
    for (const entry of content.integrations) {
      if (!entry?.type || !entry.provider || !entry.values || !Object.keys(entry.values).length) {
        throw new Error(`${location}: every integration needs a "type", a "provider" and "values".`);
      }
    }
    return new IntegrationKeysDocument(location, content, root);
  }

  /** Keys leave this machine only encrypted; plain http is for a platform running on it. */
  private static requireSafeAddress(location: string, address: string): void {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      throw new Error(`${location}: "${address}" is not an address.`);
    }
    if (url.protocol === 'https:' || (url.protocol === 'http:' && IntegrationKeysDocument.LOCAL_HOSTS.test(url.hostname))) return;
    throw new Error(`${location}: "${address}" is not https, so the keys would travel unprotected.`);
  }
}
