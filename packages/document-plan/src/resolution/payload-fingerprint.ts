import { createHash } from 'node:crypto';
import { SystemConstants } from '@fromcode119/core/client';

/**
 * A short fingerprint of a JSON payload, computed once per object: the same object asked about again
 * (a dictionary kept across requests) costs nothing the second time.
 */
export class PayloadFingerprint {
  private static readonly sites = new WeakMap<object, string>();
  private static readonly prints = new WeakMap<object, string>();

  /**
   * The same of the site's own configuration, without what in it is the visitor's: the features open to them. Two
   * people who see different features still share everything of the site that nobody is asked for by name.
   */
  static ofSite(config: Record<string, unknown>): string {
    let print = PayloadFingerprint.sites.get(config);
    if (!print) {
      print = PayloadFingerprint.of({ ...config, settings: { ...(config.settings as object | undefined), [SystemConstants.OPEN_FEATURES_NAMESPACE]: undefined } });
      PayloadFingerprint.sites.set(config, print);
    }
    return print;
  }

  /** The features a page was asked for with: what makes it another page at the same address. */
  static ofFeatures(config: Record<string, unknown>): string {
    return PayloadFingerprint.of({ features: (config.settings as Record<string, unknown> | undefined)?.[SystemConstants.OPEN_FEATURES_NAMESPACE] ?? null });
  }

  static of(payload: object): string {
    let print = PayloadFingerprint.prints.get(payload);
    if (!print) {
      print = createHash('sha1').update(JSON.stringify(payload)).digest('base64url');
      PayloadFingerprint.prints.set(payload, print);
    }
    return print;
  }
}
