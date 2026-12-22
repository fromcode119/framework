/** The page a site that is not published answers with. */
export class HoldingPage {
  /**
   * What an unpublished site says to a visitor.
   *
   * 503 rather than 404: the site exists and will be there later, and a 404 tells a crawler the
   * address is wrong.
   *
   * KNOWN LIMIT: the payload this decision reads is fetched server-to-server without the visitor's
   * cookies, so the storefront knows the site is private but not who is asking — an admin previewing
   * sees this too. The api-side gate already admits admins; wiring the same for SSR needs the
   * session forwarded on that fetch. Until then, previewing means publishing as `unlisted` first. `no-store` because the answer changes the moment somebody publishes, and
   * `X-Robots-Tag` because a holding page must never be the thing that gets indexed.
   */
  static response(message = ''): Response {
    const escaped = message.replace(/[&<>]/g, (char) => (char === '&' ? '&amp;' : char === '<' ? '&lt;' : '&gt;'));
    const body = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1">'
      + '<meta name="robots" content="noindex, nofollow">'
      + `<title>${escaped ? escaped.split('\n')[0] : 'Not published yet'}</title></head>`
      + '<body style="margin:0;display:grid;place-items:center;min-height:100vh;'
      + 'font:16px/1.5 system-ui,sans-serif;color:#334155;background:#f8fafc">'
      + `<main style="max-width:32rem;padding:0 1.5rem;text-align:center;white-space:pre-line"><p>${escaped || 'This site is not published yet.'}</p></main></body></html>`;

    return new Response(body, {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': '3600',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }

}
