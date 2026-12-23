import { CookieConstants } from '@fromcode119/core';

/** Takes an expired session's cookie away from the browser that sent it, on the surface it belongs to only. */
export class ExpiredSessionCookie {
  static clear(req: any, res: any, sessionCookieNames: string[]): void {
    const isProd = process.env.NODE_ENV === 'production';
    const isHttps = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' || req.get('x-forwarded-port') === '443';

    const baseOptions: any = {
      path: '/',
      httpOnly: true,
      secure: isProd && isHttps,
      sameSite: 'lax'
    };

    // ONLY this surface's session cookie. Admin (`fc_token`) and storefront (`userToken`) are
    // deliberately separate sessions so one person can be an admin in one tab and a customer in
    // another; clearing both meant a storefront token aging out silently killed the admin session,
    // which the operator experiences as "I clicked something and it logged me out".
    //
    // `fc_csrf` is deliberately NOT cleared: it is a single shared, identity-free token that the
    // CSRF middleware regenerates on the next status/health GET, so clearing it here only breaks
    // the OTHER surface's in-flight writes.
    let domain = process.env.COOKIE_DOMAIN;
    if (!domain && req.hostname && req.hostname.includes('.') && !req.hostname.match(/^\d+\.\d+\.\d+\.\d+$/) && req.hostname !== 'localhost') {
      const parts = req.hostname.split('.');
      if (parts.length >= 2) {
        domain = '.' + parts.slice(-2).join('.');
      }
    }

    for (const cookieName of sessionCookieNames) {
      // The storefront token is readable by its client, the admin token is httpOnly.
      const httpOnly = cookieName !== CookieConstants.CLIENT_AUTH_TOKEN;
      res.clearCookie(cookieName, { ...baseOptions, httpOnly });
      if (domain) {
        res.clearCookie(cookieName, { ...baseOptions, domain, httpOnly });
      }
    }
  }
}
