import { randomBytes } from 'crypto';
import { CookieConstants } from '@core/constants/cookie.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { MetaContextProxy } from '@core/plugin/context/meta';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { SigningSecretService } from '@core/security/signing-secret-service';

/**
 * The random number that keeps a signed-out visitor on the same side of a share or a comparison.
 *
 * Keeping it in the browser needs the visitor's yes, so it is given only after the site's consent banner
 * announced one (`VisitorConsent`), only while something on the site is shown to a part of its people, and it is
 * taken back when either ends. Nobody is told apart by address or browser instead: that would need the same yes.
 *
 * The browser holds it signed with the site's own key: a number somebody made up would otherwise be one more person
 * in a comparison, and a script could make up as many as it takes to decide one.
 */
export class VisitorPass {
  static readonly COOKIE = CookieConstants.VISITOR_PASS;
  static readonly MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
  static readonly PURPOSE = 'system.visitor-pass';
  private static readonly SHAPE = /^([A-Za-z0-9_-]{22})\.([0-9a-f]{64})$/;
  /** Every page of everybody who holds a pass checks it; a changed key is noticed within this long. */
  private static readonly KEY_FOR_MS = 60 * 1000;
  private static readonly keys = new Map<string, { key: Promise<string>; until: number }>();

  constructor(private readonly manager: IPluginManagerInterface) {}

  static create(): string {
    return randomBytes(16).toString('base64url');
  }

  /** What the browser keeps for a new pass. */
  async issue(): Promise<string> {
    const pass = VisitorPass.create();
    return `${pass}.${SigningSecretService.sign(await this.key(), pass)}`;
  }

  /** The pass a request carries; '' for none and for anything this platform did not make. */
  async read(cookies: unknown): Promise<string> {
    const value = String((cookies as Record<string, unknown> | null | undefined)?.[VisitorPass.COOKIE] ?? '');
    const [, pass, signature] = VisitorPass.SHAPE.exec(value) ?? [];
    return pass && SigningSecretService.verify(await this.key(), pass, signature) ? pass : '';
  }

  private key(): Promise<string> {
    const site = RequestContextUtils.getTenantId() ?? '';
    const kept = VisitorPass.keys.get(site);
    if (kept && kept.until > Date.now()) return kept.key;
    const key = SigningSecretService.signingKey(MetaContextProxy.createMetaProxy(this.manager), VisitorPass.PURPOSE);
    VisitorPass.keys.set(site, { key, until: Date.now() + VisitorPass.KEY_FOR_MS });
    key.catch(() => VisitorPass.keys.delete(site));
    return key;
  }
}
