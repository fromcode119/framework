import { ApiPathUtils, Logger, RequestServerTiming, RouteConstants } from '@fromcode119/core';
import { Request, Response, NextFunction } from 'express';
import { BaseMiddleware } from '@api/middlewares/base-middleware';
import { ApiConfig } from '@api/config/api-config';

/**
 * The api's access log: ONE line per finished response — host, method, path, status, duration and the
 * signed-in user's id — written through the platform `Logger` (namespace `http`), so `LOG_LEVEL` governs it.
 *
 * Written on `finish`, not on arrival, so the line carries what the request GOT, including a refusal sent by
 * a later middleware. A server error is logged at `warn`, everything else at `info`.
 *
 * A response slower than `SLOW_MS` also carries where its time went (`timing=`, the steps of `Server-Timing`:
 * names, durations and counts, never a value) — for every caller, because the slow answers worth explaining
 * are mostly the signed-in ones, which never get the header.
 *
 * Deliberately left out: the query string (tokens, emails and search terms travel there), the user's email
 * (the id identifies them without putting personal data in the log), and liveness/readiness/status probes,
 * which a watchdog calls every few seconds and would bury every real request. The platform's calls to itself
 * (`/api/internal/…`) are left out too while they are quick and succeed: there are several per page view. A slow
 * or refused one is written like any other.
 */
export class RequestLoggerMiddleware extends BaseMiddleware {
  private static readonly logger = new Logger({ namespace: 'http' });
  static readonly SLOW_MS = 1000;

  handle(req: Request, res: Response, next: NextFunction): void {
    const path = req.originalUrl.split('?')[0];
    if (this.isProbe(path)) return next();
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number((process.hrtime.bigint() - start) / 1_000_000n);
      if (ms < RequestLoggerMiddleware.SLOW_MS && res.statusCode < 400 && this.isInternal(path)) return;
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '-');
      const user = (req as any).user?.id;
      const timing = ms >= RequestLoggerMiddleware.SLOW_MS ? String(res.locals?.[RequestServerTiming.LOCALS_KEY] ?? '') : '';
      const line = `${host} ${req.method} ${path} ${res.statusCode} ${ms}ms user=${user ?? '-'}${timing ? ` timing=${timing}` : ''}`;
      if (res.statusCode >= 500) RequestLoggerMiddleware.logger.warn(line);
      else RequestLoggerMiddleware.logger.info(line);
    });
    next();
  }

  // Both compare the whole path, never a part of the address: a visitor could otherwise keep a request out of
  // the log by writing one of these names into the query string or further down the path.
  private isInternal(path: string): boolean {
    return path.startsWith(`${ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL)}/`);
  }

  private isProbe(path: string): boolean {
    const config = ApiConfig.getInstance();
    const { HEALTH, READY } = config.probeRoutes;
    return [HEALTH, READY, config.routes.system.HEALTH, config.routes.system.STATUS]
      .some((route) => path === route || path === `${config.prefixes.BASE}${route}` || path === `${config.prefixes.API}${route}`);
  }
}
