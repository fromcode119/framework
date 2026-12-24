import net from 'net';
import { AcmeDirectory, CertificateSource, CertificateStoreService, SystemConstants } from '@fromcode119/core';

/**
 * Has the certificates of a site that just moved to its own server obtained and renewed by themselves.
 *
 * The owner set this server up at its IP address, so that is where the web address will point: it is written
 * down as the platform's address, and nothing is ordered until the web address really leads there. The guide in
 * the package names the authority. Everything set here is what Settings → Infrastructure → Certificates shows,
 * and what an owner already chose there is left as it is.
 */
export class OwnCopyCertificates {
  constructor(
    private readonly db: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    private readonly certificates: Pick<CertificateStoreService, 'setSource'> = new CertificateStoreService(db),
  ) {}

  /** True when they are obtained by themselves; false on a server set up at a name, where nobody told its address. */
  async start(hosts: readonly string[], tenantId: string): Promise<boolean> {
    const address = OwnCopyCertificates.addressOf(await this.read(SystemConstants.META_KEY.ADMIN_URL));
    if (!address) return false;
    await this.fill(SystemConstants.META_KEY.CERTIFICATE_PLATFORM_ADDRESSES, address);
    await this.fill(SystemConstants.META_KEY.CERTIFICATE_ACME_DIRECTORY, String(AcmeDirectory.LETSENCRYPT.value));
    for (const host of hosts) await this.certificates.setSource(host, CertificateSource.AUTOMATIC, { tenantId });
    return true;
  }

  /** The IP address in a URL, or '' when it names a host. */
  private static addressOf(url: string): string {
    try {
      const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
      return net.isIP(host) ? host : '';
    } catch {
      return '';
    }
  }

  private async read(key: string): Promise<string> {
    return String((await this.db.findOne(SystemConstants.TABLE.META, { key }))?.value ?? '').trim();
  }

  private async fill(key: string, value: string): Promise<void> {
    const row = await this.db.findOne(SystemConstants.TABLE.META, { key });
    if (!row) await this.db.insert(SystemConstants.TABLE.META, { key, value, updated_at: new Date() });
    else if (!String(row.value ?? '').trim()) await this.db.update(SystemConstants.TABLE.META, { key }, { value, updated_at: new Date() });
  }
}
