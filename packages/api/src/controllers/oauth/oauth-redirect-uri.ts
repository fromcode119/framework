/**
 * Which addresses an authorization may be sent back to.
 *
 * Two kinds only. A native app on the person's own computer listens on a loopback address on whatever
 * port it got (RFC 8252 §7.3), so for loopback the PORT is the one part that may differ from what was
 * registered. Everything else is an https address that must match what was registered byte for byte —
 * no prefix match, no wildcard, so an authorization can never be steered to an address nobody
 * registered (the open redirect RFC 6749 §10.15 warns about).
 */
export class OAuthRedirectUri {
  private static readonly LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost']);

  /** Whether `value` may be REGISTERED at all. */
  static isAcceptable(value: string): boolean {
    const url = OAuthRedirectUri.parse(value);
    if (!url || url.hash || url.username || url.password) return false;
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && OAuthRedirectUri.LOOPBACK_HOSTS.has(url.hostname);
  }

  /** Whether `presented` (from an authorization request) is the registered `registered`. */
  static matches(registered: string, presented: string): boolean {
    if (!OAuthRedirectUri.isAcceptable(registered) || !OAuthRedirectUri.isAcceptable(presented)) return false;
    if (registered === presented) return true;
    const a = OAuthRedirectUri.parse(registered)!;
    const b = OAuthRedirectUri.parse(presented)!;
    if (a.protocol !== 'http:' || !OAuthRedirectUri.LOOPBACK_HOSTS.has(a.hostname)) return false;
    return a.protocol === b.protocol && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
  }

  /** `redirectUri` with the response parameters added — the address the browser is sent to. */
  static withParams(redirectUri: string, params: Record<string, string>): string {
    const url = new URL(redirectUri);
    for (const [name, value] of Object.entries(params)) {
      if (value) url.searchParams.set(name, value);
    }
    return url.toString();
  }

  private static parse(value: string): URL | null {
    try {
      return new URL(String(value || ''));
    } catch {
      return null;
    }
  }
}
