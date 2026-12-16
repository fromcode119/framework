import http from 'http';
import { performance } from 'perf_hooks';
import { RequestServerTiming } from '@core/context/request-server-timing';
import zlib from 'zlib';
import { Request, Response, NextFunction } from 'express';
import { PluginGuestConnections } from '@core/plugin/host/connections/plugin-guest-connections';
import { PluginGuestHttp } from '@core/plugin/host/plugin-guest-http';
import { PluginGuestClientContentType } from '@core/plugin/host/plugin-guest-client-content-type';
import { NetworkAddressUtils } from '@core/security/network-address-utils';
import { SitePluginResponseRules } from '@core/plugin/host/site-plugin-response-rules';
import { ResponseCompressionPolicy } from '@core/security/response-compression-policy';

/**
 * Forwards one Express request to the guest's Unix socket and streams the answer back.
 *
 * The request the host already parsed is re-sent as JSON; anything it did not parse (multipart, raw
 * bodies) is piped through untouched so a plugin's own multer keeps working — except to a middleware,
 * which never receives an unparsed body (the route after it needs it). The host's established
 * user and the invocation token travel as private `x-fc-*` headers that the guest strips. A guest that
 * does not answer within the timeout gets a 504 here and is reported to the host, which restarts it.
 */
export class PluginHostHttpProxy {
  /**
   * A SITE's plugin answers on every host the api does — the shared admin included — so what it
   * receives and what it may send back is narrower than a platform plugin's:
   *  - never the caller's credentials. The session cookie and `Authorization` of whoever calls its
   *    route (a platform administrator viewing that site, too) would be the uploader's to replay. The
   *    user it needs already travels as the host's private user header.
   *  - never a cookie, and never a page that runs in that host's origin: its answer is served in an
   *    opaque origin, whatever policy it asked for.
   */
  static readonly SITE_PLUGIN_REQUEST_HEADERS_DROPPED = ['cookie', 'authorization', 'proxy-authorization'] as const;
  static readonly SITE_PLUGIN_RESPONSE_HEADERS_DROPPED = ['set-cookie', 'content-security-policy', 'content-security-policy-report-only', 'x-content-type-options'] as const;
  /** Sandboxed, and framed only by its own site: a widget on another site's page is not this site's widget. */
  static readonly SITE_PLUGIN_RESPONSE_POLICY = "sandbox allow-scripts allow-forms allow-popups allow-downloads; frame-ancestors 'self'";

  /** Requests being served, per routes socket: a replaced plugin process is retired only once its count is 0. */
  private readonly serving = new Map<string, number>();

  /** A JSON answer larger than this streams through as it is rather than being held to compress. */
  private static readonly MAX_COMPRESS_BYTES = 16 * 1024 * 1024;

  constructor(private socketPath: string) {}

  /**
   * A plugin's JSON answer is gzipped here, by the same `ResponseCompressionPolicy` as the api's own
   * routes: it streams back from the guest and never passes the api's `res.json`, so every plugin
   * answer used to reach the client uncompressed.
   */
  private static compressible(req: Request, reply: http.IncomingMessage): boolean {
    if (reply.headers['content-encoding']) return false;
    if (!String(reply.headers['content-type'] || '').toLowerCase().includes('application/json')) return false;
    if (Number(reply.headers['content-length'] || 0) > PluginHostHttpProxy.MAX_COMPRESS_BYTES) return false;
    return ResponseCompressionPolicy.mayCompress(req);
  }

  /** Holds the answer, then sends it gzipped — or as it was, when it is small or holds a request secret. */
  private static sendCompressed(req: Request, res: Response, reply: http.IncomingMessage): void {
    const chunks: Buffer[] = [];
    reply.on('data', (chunk: Buffer) => chunks.push(chunk));
    reply.on('end', () => {
      const body = Buffer.concat(chunks);
      res.vary('Accept-Encoding');
      res.removeHeader('Content-Length');
      if (!ResponseCompressionPolicy.compressesBody(body.toString('utf8'), ResponseCompressionPolicy.secrets(req))) {
        res.end(body);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.end(zlib.gzipSync(body));
    });
  }

  private static isMiddleware(targetPath: string | undefined): boolean {
    return Boolean(targetPath?.startsWith(`${PluginGuestHttp.MIDDLEWARE_PATH}/`));
  }

  inFlight(socketPath: string): number {
    return this.serving.get(socketPath) ?? 0;
  }

  /** A restarted guest may live in a new directory; the next request goes there. */
  retarget(socketPath: string): void {
    this.socketPath = socketPath;
  }

  forward(
    req: Request,
    res: Response,
    next: NextFunction,
    envelope: { token: string; tenantId: string | null; locale: string; siteLocale: string; revision: string; cacheMaxAgeMs: number; targetPath?: string; originalUrl?: string; connectionId?: string | null; siteOwned?: boolean },
    timeoutMs: number,
    onTimeout: () => void,
    quietForMs: () => number = () => Infinity,
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      const headers: Record<string, string | string[] | undefined> = { ...req.headers };
      delete headers.host;
      delete headers.connection;
      delete headers['content-length'];
      delete headers['transfer-encoding'];
      for (const header of PluginGuestHttp.PRIVATE_HEADERS) delete headers[header];
      if (envelope.siteOwned) for (const header of PluginHostHttpProxy.SITE_PLUGIN_REQUEST_HEADERS_DROPPED) delete headers[header];
      headers[PluginGuestHttp.HEADER_TOKEN] = envelope.token;
      const clientIp = NetworkAddressUtils.resolveClientIp(req);
      if (clientIp) headers[PluginGuestHttp.HEADER_CLIENT_IP] = clientIp;
      headers[PluginGuestHttp.HEADER_TENANT] = envelope.tenantId ?? '';
      headers[PluginGuestHttp.HEADER_LOCALE] = envelope.locale;
      headers[PluginGuestHttp.HEADER_SITE_LOCALE] = envelope.siteLocale;
      headers[PluginGuestHttp.HEADER_CACHE] = PluginGuestHttp.encodeCacheScope(envelope);
      // Which api this request came through, when the process is one this api took over (never the client's say).
      if (envelope.connectionId) headers[PluginGuestConnections.HEADER_CONNECTION] = envelope.connectionId; else delete headers[PluginGuestConnections.HEADER_CONNECTION];
      headers[PluginGuestHttp.HEADER_USER] = PluginGuestHttp.encodeUser((req as any).user);
      if (envelope.originalUrl) headers[PluginGuestHttp.HEADER_ORIGINAL_URL] = envelope.originalUrl;

      // A webhook keeps its ORIGINAL bytes (the host captured `req.rawBody` for webhook paths): re-serialising
      // the parsed JSON would change whitespace and key order and break the provider's signature check.
      const rawBody = (req as any).rawBody;
      const forwardRaw = Buffer.isBuffer(rawBody) && rawBody.length > 0;
      const parsedBody = (req as any).body;
      const sendParsed = !forwardRaw && parsedBody !== undefined && parsedBody !== null && typeof parsedBody === 'object' && !Buffer.isBuffer(parsedBody) && Object.keys(parsedBody).length > 0;
      const serialized = forwardRaw ? rawBody : (sendParsed ? Buffer.from(JSON.stringify(parsedBody)) : null);
      if (serialized) {
        if (forwardRaw) headers[PluginGuestHttp.HEADER_RAW_BODY] = '1';
        else {
          const declared = String(req.headers['content-type'] ?? '').trim();
          if (declared) headers[PluginGuestClientContentType.HEADER] = declared;
          headers['content-type'] = 'application/json';
        }
        headers['content-length'] = String(serialized.length);
      }

      // The socket is fixed for THIS request: a replacement that happens while it runs changes where the
      // next one goes, and this one finishes on the process it started on.
      const socketPath = this.socketPath;
      this.serving.set(socketPath, this.inFlight(socketPath) + 1);
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        const left = this.inFlight(socketPath) - 1;
        if (left > 0) this.serving.set(socketPath, left); else this.serving.delete(socketPath);
        resolve();
      };

      const sentAt = performance.now();
      const upstream = http.request({
        socketPath,
        method: req.method,
        path: envelope.targetPath ?? req.url,
        headers: headers as http.OutgoingHttpHeaders,
        timeout: timeoutMs,
      }, (reply) => {
        // From sending the request to the plugin's answer starting: its handler plus the way there and back.
        RequestServerTiming.record('plugin-upstream', performance.now() - sentAt);
        if (reply.headers[PluginGuestHttp.HEADER_NEXT]) {
          reply.resume();
          reply.on('end', () => { finish(); next(); });
          return;
        }
        // A site's plugin shows a page only inside its widget (SitePluginResponseRules).
        if (envelope.siteOwned && SitePluginResponseRules.refusesDocument(reply.statusCode ?? 502, reply.headers['content-type'], req.headers['sec-fetch-dest'])) {
          reply.resume();
          reply.on('end', finish);
          res.status(403).set({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Security-Policy': PluginHostHttpProxy.SITE_PLUGIN_RESPONSE_POLICY, 'X-Content-Type-Options': 'nosniff' })
            .send(SitePluginResponseRules.REFUSAL);
          return;
        }
        res.status(reply.statusCode ?? 502);
        const dropped: readonly string[] = envelope.siteOwned ? PluginHostHttpProxy.SITE_PLUGIN_RESPONSE_HEADERS_DROPPED : [];
        for (const [name, value] of Object.entries(reply.headers)) {
          if (value !== undefined && !['connection', 'transfer-encoding', 'keep-alive', ...dropped].includes(name)) res.setHeader(name, value as string | string[]);
        }
        if (envelope.siteOwned) {
          res.setHeader('Content-Security-Policy', PluginHostHttpProxy.SITE_PLUGIN_RESPONSE_POLICY);
          res.setHeader('X-Content-Type-Options', 'nosniff');
        }
        if (PluginHostHttpProxy.compressible(req, reply)) PluginHostHttpProxy.sendCompressed(req, res, reply);
        else reply.pipe(res);
        reply.on('end', finish);
        reply.on('error', () => { if (!res.headersSent) res.status(502); res.end(); finish(); });
      });

      upstream.on('timeout', () => {
        // The deadline is on the request's SILENCE: a guest still calling the host for this request (a
        // checkout of a hundred lines, each its own stock write) is working and is given more time.
        const quiet = quietForMs();
        if (quiet < timeoutMs) {
          upstream.setTimeout(Math.max(1, timeoutMs - quiet));
          return;
        }
        upstream.destroy(new Error('guest timeout'));
        if (!res.headersSent) res.status(504).json({ error: 'plugin_timeout', message: 'The plugin did not answer in time and is being restarted.' });
        onTimeout();
        finish();
      });
      upstream.on('error', (error) => {
        if (!res.headersSent) res.status(502).json({ error: 'plugin_unavailable', message: error.message });
        finish();
      });

      if (serialized) {
        upstream.end(serialized);
      } else if (PluginHostHttpProxy.isMiddleware(envelope.targetPath)) {
        // A middleware decides and usually steps aside, and the route after it must still find the body:
        // a file being uploaded can be read once, and piping it here left that route with nothing.
        upstream.end();
      } else if (req.readable && !(req as any)._readableState?.ended) {
        req.pipe(upstream);
      } else {
        upstream.end();
      }
    });
  }
}
