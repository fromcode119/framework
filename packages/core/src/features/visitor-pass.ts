import { randomBytes } from 'crypto';
import { CookieConstants } from '@core/constants/cookie.constants';

/**
 * The random number that keeps a signed-out visitor on the same side of a share or a comparison.
 *
 * Keeping it in the browser needs the visitor's yes, so it is given only after the site's consent banner
 * announced one (`VisitorConsent`), only while something on the site is shown to a part of its people, and it is
 * taken back when either ends. Nobody is told apart by address or browser instead: that would need the same yes.
 */
export class VisitorPass {
  static readonly COOKIE = CookieConstants.VISITOR_PASS;
  static readonly MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
  private static readonly SHAPE = /^[A-Za-z0-9_-]{22}$/;

  static create(): string {
    return randomBytes(16).toString('base64url');
  }

  /** The pass a request carries; '' for none and for anything this platform did not make. */
  static read(cookies: unknown): string {
    const value = String((cookies as Record<string, unknown> | null | undefined)?.[VisitorPass.COOKIE] ?? '');
    return VisitorPass.SHAPE.test(value) ? value : '';
  }
}
