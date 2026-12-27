import http from 'http';
import { promisify } from 'util';
import zlib from 'zlib';
import { TenantRouteMap } from '@fromcode119/core';
import { IShownSite } from '@cli/services/gateway/site-path/interfaces/shown-site.interface';
import { SitePathMarkup } from '@cli/services/gateway/site-path/site-path-markup';

/**
 * A site shown under a path of another site's address (`example.com/de`), as the site form's "Public
 * address" says.
 *
 * On the way in the path comes off and the request goes on under the site's own host, so routing, the api
 * and every renderer see an ordinary site on an ordinary host. On the way out the path goes back in front
 * of the addresses the answer names. Requests for every other site are not touched.
 */
export class GatewaySitePath {
  private static readonly brotli = promisify(zlib.brotliCompress) as (input: Buffer, options: zlib.BrotliOptions) => Promise<Buffer>;
  private static readonly gzip = promisify(zlib.gzip) as (input: Buffer) => Promise<Buffer>;
  private readonly sites = new WeakMap<http.IncomingMessage, IShownSite>();
  private readonly encodings = new WeakMap<http.IncomingMessage, string>();

  /** Hands the request on as the shown site's own; does nothing for any other request. */
  enter(map: TenantRouteMap | null, host: string, req: http.IncomingMessage): void {
    const url = req.url || '/';
    const found = map && !map.setup ? map.siteAt(host, url) : null;
    if (!found) {
      if (map && !map.setup) GatewaySitePath.nameNeighbour(req, map, host);
      return;
    }
    const publicHost = String(req.headers['x-forwarded-host'] || req.headers.host || host).split(',')[0].trim().toLowerCase();
    const port = /:\d+$/.exec(publicHost)?.[0] ?? '';
    const site: IShownSite = { address: found.address, siteHost: `${found.siteHost}${port}`, publicHost };
    this.sites.set(req, site);
    req.url = found.address.inner(url) ?? url;
    req.headers.host = site.siteHost;
    req.headers['x-forwarded-host'] = site.siteHost;
    GatewaySitePath.nameSender(req, site);
    GatewaySitePath.ownCookies(req, site);
    // The answer is read here, so it is asked for plain and compressed for the visitor afterwards.
    this.encodings.set(req, String(req.headers['accept-encoding'] || ''));
    req.headers['accept-encoding'] = 'identity';
  }

  /** Whether this request's answer is finished here (`answer`) instead of being piped by the proxy. */
  owns(req: http.IncomingMessage): boolean {
    return this.sites.has(req);
  }

  async answer(proxyRes: http.IncomingMessage, req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const site = this.sites.get(req)!;
    const headers = GatewaySitePath.headers(proxyRes.headers, site);
    const rewrite = GatewaySitePath.rewriter(proxyRes);
    if (!rewrite || req.method === 'HEAD') {
      if (rewrite) delete headers['content-length'];
      res.writeHead(proxyRes.statusCode || 502, headers);
      proxyRes.on('error', () => res.destroy());
      proxyRes.pipe(res);
      return;
    }
    const parts: Buffer[] = [];
    try {
      for await (const part of proxyRes) parts.push(part as Buffer);
      const body = await this.compressed(Buffer.from(rewrite(Buffer.concat(parts).toString('utf8'), site)), req, headers);
      headers['content-length'] = String(body.length);
      res.writeHead(proxyRes.statusCode || 502, headers);
      res.end(body);
    } catch {
      // The app or the visitor went away half-way: there is no page to finish.
      res.destroy();
    }
  }

  private async compressed(body: Buffer, req: http.IncomingMessage, headers: http.OutgoingHttpHeaders): Promise<Buffer> {
    const accepted = this.encodings.get(req) ?? '';
    headers.vary = [headers.vary, 'Accept-Encoding'].filter(Boolean).join(', ');
    if (/\bbr\b/.test(accepted)) {
      headers['content-encoding'] = 'br';
      return GatewaySitePath.brotli(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
    }
    if (!/\bgzip\b/.test(accepted)) return body;
    headers['content-encoding'] = 'gzip';
    return GatewaySitePath.gzip(body);
  }

  private static rewriter(answer: http.IncomingMessage): ((text: string, site: IShownSite) => string) | null {
    const type = String(answer.headers['content-type'] || '').toLowerCase();
    if (answer.headers['content-encoding'] && answer.headers['content-encoding'] !== 'identity') return null;
    if (type.startsWith('text/html')) return SitePathMarkup.html;
    return type.startsWith('application/manifest+json') ? SitePathMarkup.manifest : null;
  }

  private static headers(upstream: http.IncomingHttpHeaders, site: IShownSite): http.OutgoingHttpHeaders {
    const headers: http.OutgoingHttpHeaders = { ...upstream };
    delete headers['transfer-encoding'];
    delete headers.connection;
    if (upstream.location) headers.location = SitePathMarkup.location(upstream.location, site);
    if (upstream['set-cookie']) headers['set-cookie'] = upstream['set-cookie'].map((cookie) => SitePathMarkup.cookie(cookie, site));
    if (upstream.link) headers.link = SitePathMarkup.link(String(upstream.link), site);
    return headers;
  }

  /**
   * A browser sends the cookies of the host's own site along with this site's, under the same names, the
   * longest path first. Only the first of a name is this site's; readers differ on which one they take.
   */
  private static ownCookies(req: http.IncomingMessage, site: IShownSite): void {
    if (!req.headers.cookie) return;
    const own = new Map<string, string>();
    for (const part of req.headers.cookie.split(';')) {
      const sent = part.split('=')[0].trim();
      const name = SitePathMarkup.ownName(sent, site);
      if (name && !own.has(name)) own.set(name, `${name}${part.trim().slice(sent.length)}`);
    }
    req.headers.cookie = [...own.values()].join('; ');
  }

  /**
   * Who sent the request, in the site's own terms. A browser sees ONE origin for every site on this host,
   * so only the page's address tells them apart: a page under the path is this site's own, and any other
   * page of the host stays what it is, another site, for the api's own checks.
   */
  private static nameSender(req: http.IncomingMessage, site: IShownSite): void {
    const page = GatewaySitePath.urlOf(req.headers.referer);
    const inner = page?.host.toLowerCase() === site.publicHost ? site.address.inner(`${page.pathname}${page.search}`) : null;
    if (page && inner !== null) {
      const own = `${page.protocol}//${site.siteHost}`;
      req.headers.referer = `${own}${inner}`;
      if (GatewaySitePath.urlOf(req.headers.origin)?.host.toLowerCase() === site.publicHost) req.headers.origin = own;
    } else if (req.headers['sec-fetch-site'] === 'same-origin') {
      req.headers['sec-fetch-site'] = 'same-site';
    }
  }

  /** The other way round: a page of a site shown under a path of this host is no page of the host's own site. */
  private static nameNeighbour(req: http.IncomingMessage, map: TenantRouteMap, host: string): void {
    if (req.headers['sec-fetch-site'] !== 'same-origin' || !map.hasSitesUnder(host)) return;
    const page = GatewaySitePath.urlOf(req.headers.referer);
    if (!page || map.siteAt(host, page.pathname)) req.headers['sec-fetch-site'] = 'same-site';
  }

  private static urlOf(value: unknown): URL | null {
    try { return new URL(String(value || '')); } catch { return null; }
  }
}
