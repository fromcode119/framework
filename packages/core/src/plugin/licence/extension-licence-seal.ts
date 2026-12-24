import fs from 'fs';
import path from 'path';
import { IExtensionLicenceSeal } from '@core/plugin/licence/interfaces/extension-licence-seal.interface';

/**
 * The file that makes an extension ask for a key: `licence.json` beside its manifest, naming the product
 * and the public half of the key its licences are signed with.
 *
 * It is written only into a copy that is handed over to run elsewhere, so an extension installed any other
 * way never asks. The extension's checksum covers it like every other file: taking it out of a handed-over
 * copy is a change to the extension, refused at the next start.
 */
export class ExtensionLicenceSeal {
  static readonly FILE = 'licence.json';

  static write(extensionDir: string, seal: IExtensionLicenceSeal): void {
    fs.writeFileSync(path.join(extensionDir, ExtensionLicenceSeal.FILE), `${JSON.stringify({ product: seal.product, publicKey: seal.publicKey }, null, 2)}\n`);
  }

  /** The seal, or null where there is none. A seal nobody can read is refused, not ignored. */
  static read(extensionDir: string): IExtensionLicenceSeal | null {
    const file = path.join(extensionDir, ExtensionLicenceSeal.FILE);
    if (!fs.existsSync(file)) return null;
    const stored = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<IExtensionLicenceSeal>;
    if (!stored?.product || !stored?.publicKey) throw new Error(`${ExtensionLicenceSeal.FILE} names no product or public key`);
    return { product: String(stored.product), publicKey: String(stored.publicKey) };
  }
}
