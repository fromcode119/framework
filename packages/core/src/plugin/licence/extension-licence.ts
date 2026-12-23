import { createPublicKey, verify } from 'crypto';
import semver from 'semver';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { IExtensionLicenceSeal } from '@core/plugin/licence/interfaces/extension-licence-seal.interface';
import { IExtensionLicenceTerms } from '@core/plugin/licence/interfaces/extension-licence-terms.interface';

/**
 * A signed licence: `<prefix>.<payload>.<signature>`, the payload base64url JSON and the signature Ed25519
 * over exactly those bytes. It is checked with the public key alone, so an installation that runs on
 * somebody's own server never has to ask anyone whether it may start.
 */
export class ExtensionLicence {
  /** The console and the api, when they answer on names of their own; `www.` is dropped from every address. */
  private static readonly OWN_NAMES = ['admin', 'api'];

  constructor(readonly terms: IExtensionLicenceTerms) {}

  /** The licence in `token` when its signature holds for `seal` and it names the same product, else null. */
  static open(token: string, seal: IExtensionLicenceSeal): ExtensionLicence | null {
    const parts = token.trim().split('.');
    if (parts.length !== 3 || !parts[0]) return null;
    const bytes = Buffer.from(parts[1], 'base64url');
    if (!verify(null, bytes, createPublicKey(seal.publicKey), Buffer.from(parts[2], 'base64url'))) return null;
    const payload = CoercionUtils.toObject(ExtensionLicence.json(bytes));
    if (CoercionUtils.toString(payload.product) !== seal.product) return null;
    const hosts = Array.isArray(payload.hosts) ? payload.hosts.map((host) => ExtensionLicence.host(host)).filter(Boolean) : [];
    const extensions = Object.fromEntries(Object.entries(CoercionUtils.toObject(payload.extensions)).map(([slug, version]) => [slug, CoercionUtils.toString(version)]));
    return new ExtensionLicence({ reference: CoercionUtils.toString(payload.lid), product: seal.product, hosts, extensions });
  }

  /**
   * `host` itself, or one of the platform's own addresses beside it. Nothing else under it: a licence for a
   * shared ending (`co.uk`, `github.io`) would otherwise be good for everybody registered there.
   */
  coversHost(host: string): boolean {
    const asked = ExtensionLicence.host(host);
    return this.terms.hosts.some((named) => asked === named || ExtensionLicence.OWN_NAMES.some((name) => asked === `${name}.${named}`));
  }

  names(slug: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.terms.extensions, slug);
  }

  /** True for the version it was issued with and every older one. */
  coversVersion(slug: string, version: string): boolean {
    const newest = semver.valid(this.terms.extensions[slug] ?? '');
    const installed = semver.valid(version);
    return Boolean(newest && installed && semver.lte(installed, newest));
  }

  /** A host without scheme, port or `www.`, lower case. */
  static host(value: unknown): string {
    return CoercionUtils.toString(value).trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/:].*$/, '').replace(/^www\./, '');
  }

  private static json(bytes: Buffer): unknown {
    try {
      return JSON.parse(bytes.toString('utf8'));
    } catch {
      return null;
    }
  }
}
