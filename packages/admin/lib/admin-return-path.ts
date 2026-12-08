/**
 * Where the sign-in page sends a person after they sign in, when the page that sent them there asked
 * for its own address back (`/login?next=…`) — the consent page does, so an app's request survives
 * the sign-in.
 *
 * Only a path on THIS console: `//host` and `/\host` are protocol-relative addresses a browser follows
 * off-site, and anything with a scheme is another site. Those, and anything else, answer '' — the
 * console's start page — so the parameter can never become an open redirect.
 */
export class AdminReturnPath {
  static readonly PARAM = 'next';

  static safe(value: unknown): string {
    const path = String(value ?? '').trim();
    if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return '';
    if (/[\u0000-\u001f\\]/.test(path)) return '';
    return path;
  }
}
