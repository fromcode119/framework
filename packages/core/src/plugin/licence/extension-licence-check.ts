import fs from 'fs';
import net from 'net';
import path from 'path';
import { ProjectPaths } from '@core/config/paths';
import { ExtensionLicence } from '@core/plugin/licence/extension-licence';
import { ExtensionLicenceSeal } from '@core/plugin/licence/extension-licence-seal';
import { IExtensionLicenceSeal } from '@core/plugin/licence/interfaces/extension-licence-seal.interface';
import { IExtensionLicenceVerdict } from '@core/plugin/licence/interfaces/extension-licence-verdict.interface';

/**
 * May this extension run on this installation?
 *
 * An extension without a seal always may. A sealed one needs a key file in `data/licences` whose signature
 * holds, that names it at this version or a newer one, and that names an address this installation answers
 * at. An installation that has no public address yet — a fresh server opened by its IP, a try-out on
 * somebody's own computer — is not asked for the address: it has none to compare.
 */
export class ExtensionLicenceCheck {
  static readonly DIR = 'licences';
  static readonly EXTENSION = '.lic';

  constructor(
    private readonly hosts: () => Promise<string[]>,
    private readonly directory: () => string = () => path.join(ProjectPaths.getDataDir(), ExtensionLicenceCheck.DIR),
  ) {}

  async of(slug: string, version: string, extensionDir: string | undefined): Promise<IExtensionLicenceVerdict> {
    let seal: IExtensionLicenceSeal | null;
    try {
      seal = extensionDir ? ExtensionLicenceSeal.read(extensionDir) : null;
    } catch (error) {
      return this.refused(`The licence file inside "${slug}" cannot be read: ${(error as Error).message}. Copy the extension's folder again from the package you were given.`);
    }
    if (!seal) return { ok: true, message: '' };

    const naming = this.held(seal).filter((licence) => licence.names(slug));
    if (!naming.length) return this.refused(`"${slug}" needs a key and none was found. Put the key file you were given in data/${ExtensionLicenceCheck.DIR}, then enable it.`);
    const current = naming.filter((licence) => licence.coversVersion(slug, version));
    if (!current.length) return this.refused(`The key for "${slug}" covers version ${naming[0].terms.extensions[slug]}, and version ${version} is installed. Use the key that came with this version.`);
    const addresses = (await this.hosts()).map((host) => ExtensionLicence.host(host)).filter((host) => ExtensionLicenceCheck.isPublic(host));
    if (addresses.length && !addresses.some((host) => current.some((licence) => licence.coversHost(host)))) {
      return this.refused(`The key for "${slug}" is for ${current[0].terms.hosts.join(', ') || 'no address'}, and this installation answers at ${addresses.join(', ')}.`);
    }
    return { ok: true, message: '' };
  }

  /** Every licence in the key folder that the seal's key signed. */
  private held(seal: IExtensionLicenceSeal): ExtensionLicence[] {
    const directory = this.directory();
    if (!fs.existsSync(directory)) return [];
    return fs.readdirSync(directory)
      .filter((name) => name.endsWith(ExtensionLicenceCheck.EXTENSION))
      .sort()
      .map((name) => ExtensionLicence.open(fs.readFileSync(path.join(directory, name), 'utf8'), seal))
      .filter((licence): licence is ExtensionLicence => licence !== null);
  }

  private refused(message: string): IExtensionLicenceVerdict {
    return { ok: false, message };
  }

  private static isPublic(host: string): boolean {
    return host.includes('.') && !net.isIP(host) && !/\.(?:localhost|local|test|internal)$/.test(host);
  }
}
