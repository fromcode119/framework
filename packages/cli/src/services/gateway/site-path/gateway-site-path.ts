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
    if (!found) return;
    const publicHost = String(req.headers['x-forwarded-host'] || req.headers.host || host).split(',')[0].trim().toLowerCase();
    const port = /:\d+$/.exec(publicHost)?.[0] ?? '';
    const site: IShownSite = { address: found.address, siteHost: `${found.siteHost}${port}`, publicHost };
    this.sites.set(req, site);
    req.url = found.address.inner(url) ?? url;
    req.headers.host = site.siteHost;
    req.headers['x-forwarded-host'] = site.siteHost;
    GatewaySitePath.asOwnPage(req, 'origin', site);
    GatewaySitePath.asOwnPage(req, 'referer', site);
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

  /** `https://example.com/de/prices` is the site's own page: named so, it is same-site for the api's checks. */
  private static asOwnPage(req: http.IncomingMessage, header: 'origin' | 'referer', site: IShownSite): void {
    const value = String(req.headers[header] || '');
    try {
      const url = new URL(value);
      if (url.host.toLowerCase() !== site.publicHost) return;
      if (header === 'referer' && site.address.inner(url.pathname) === null) return;
      const path = header === 'referer' ? site.address.inner(`${url.pathname}${url.search}`) ?? '' : '';
      req.headers[header] = `${url.protocol}//${site.siteHost}${path}`;
    } catch { /* absent, or `null`: nothing to name */ }
  }
}
