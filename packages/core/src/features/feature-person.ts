import { createHash } from 'crypto';
import { RequestContextUtils } from '@core/context/request-context';

/**
 * Who is asking, as far as a random part of everybody needs to know: the account, or the browser that carries a
 * visitor pass (given only after its visitor agreed, `VisitorPass`). Neither is anybody in particular: '' means the
 * person is always shown the usual site and is never counted.
 */
export class FeaturePerson {
  /** The same account falls on the same side on every device; the pass is asked only when nobody is signed in. */
  static of(userId: unknown): string {
    const account = String(userId ?? '').trim();
    if (account) return `account:${account}`;
    const pass = RequestContextUtils.getVisitorPass();
    return pass ? `visitor:${pass}` : '';
  }

  /** Everybody this request may be: a sale made signed out and recorded for an account belongs to either. */
  static candidates(userId: unknown): string[] {
    const account = String(userId ?? '').trim() || RequestContextUtils.getSessionUserId() || '';
    const pass = RequestContextUtils.getVisitorPass();
    return [account ? `account:${account}` : '', pass ? `visitor:${pass}` : ''].filter(Boolean);
  }

  /**
   * Where the person falls among everybody, 0 up to 100 and always the same for the same `split`. Raising a share
   * therefore only adds people; nobody who already sees the feature loses it.
   */
  static position(split: string, person: string): number {
    return (createHash('sha256').update(`${split}|${person}`).digest().readUInt32BE(0) / 2 ** 32) * 100;
  }

  /** What a comparison keeps of the person: enough to count them once, and not who they are. */
  static mark(comparisonId: string, person: string): string {
    return createHash('sha256').update(`mark|${comparisonId}|${person}`).digest('base64url');
  }
}
