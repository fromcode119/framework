import { ApiVersionUtils, CookieConstants } from '@fromcode119/core/client';
import { ResponseDrain } from './response-drain';
import { ServerApiInflight } from './server-api-inflight';
import { ServerFetchOutcome } from './server-fetch-outcome';
import { ServerApiConfig } from './server-api-config';
import { ServerApiErrors } from './server-api-errors';
import { ServerApiHost } from './server-api-host';

export class ServerApi {

  static extractFirstDoc(result: unknown): unknown {
    if (Array.isArray(result)) return result[0] || null;
    const r = result as Record<string, unknown>;
    if (Array.isArray(r?.docs)) return (r.docs as unknown[])[0] || null;
    return r?.doc || result || null;
  }

  /**
   * Forward the signed-in visitor's framework session cookie (`userToken`) into
   * server-side API fetches so per-request SSR (force-dynamic pages) resolves with
   * the visitor's identity. Without this the API sees every SSR fetch as anonymous,
   * which makes members-only gated pages render the paywall even for entitled members.
   * Safe outside a request scope: `cookies()` throws there and we forward nothing.
   *
   * `forwardOperatorSession` additionally presents the OPERATOR's admin session (`fc_token`, set on
   * the shared cookie domain, so the browser already sends it here) as a Bearer token. It exists for
   * ONE caller: a `?preview=1` resolve. The admin's "Preview" button is a plain navigation to this
   * storefront, and the admin and storefront sessions are deliberately separate cookies — so without
   * this the API sees an anonymous request and, now that a query parameter no longer grants preview,
   * would answer 404 for the operator's own draft. The API's auth middleware accepts a Bearer token
   * on non-admin surfaces, and preview remains gated on that token's roles/permissions
   * (`ContentPreviewAccessUtils`), so forwarding it grants nothing a plain visitor's token would not.
   */
  static async buildForwardedAuthHeaders(
    options: { forwardOperatorSession?: boolean } = {},
  ): Promise<Record<string, string>> {
    try {
      const visitor = ServerApiHost.context();
      const forwarded: Record<string, string> = {};
      const forwardedCookies: string[] = [];
      const token = await visitor.cookie(CookieConstants.CLIENT_AUTH_TOKEN);
      if (token) forwardedCookies.push(`${CookieConstants.CLIENT_AUTH_TOKEN}=${encodeURIComponent(token)}`);

      // THE PREVIEW SESSION, on every server-side call, not just the config one. A site that is not
      // published is refused by the api with a 503 — `/system/resolve`, the page document, every
      // plugin endpoint the render touches — so forwarding it only where the visibility question is
      // asked would get the operator past the holding page and then hand them an empty site.
      const preview = await visitor.cookie(CookieConstants.SITE_PREVIEW);
      if (preview) forwardedCookies.push(`${CookieConstants.SITE_PREVIEW}=${encodeURIComponent(preview)}`);

      // Which features this visitor sees while one of them is shown to a part of everybody. The page may be kept
      // for others, so nothing but a pass gets through: a decoded value holding `; name=…` would be another cookie.
      const pass = await visitor.cookie(CookieConstants.VISITOR_PASS);
      if (CookieConstants.VISITOR_PASS_SHAPE.test(pass)) forwardedCookies.push(`${CookieConstants.VISITOR_PASS}=${pass}`);

      if (forwardedCookies.length) forwarded.cookie = forwardedCookies.join('; ');

      if (options.forwardOperatorSession) {
        const operatorToken = await visitor.cookie(CookieConstants.AUTH_TOKEN);
        if (operatorToken) forwarded.authorization = `Bearer ${operatorToken}`;
      }

      // THE TENANT. A server-to-server fetch reaches the API as `Host: api:3000`, and on a
      // multi-tenant deployment the API routes the storefront by host — so without this every SSR
      // fetch (`/system/frontend`, `/system/resolve`, the page document itself) answered
      // `404 unknown_host` and the storefront rendered an empty shell with a 200. The public host of
      // the INCOMING request is what identifies the customer; `x-forwarded-host` is what the API's
      // tenant router reads first (`RequestTenantService.hostFrom`). Harmless on a single-tenant
      // deployment, where the tenancy middleware passes everything through.
      const publicHost = String(await visitor.header('x-forwarded-host') || await visitor.header('host')).split(',')[0].trim();
      if (publicHost) forwarded['x-forwarded-host'] = publicHost;
      const publicProto = String(await visitor.header('x-forwarded-proto')).split(',')[0].trim();
      if (publicProto) forwarded['x-forwarded-proto'] = publicProto;

      return forwarded;
    } catch {
      // No request scope (e.g. build-time) — nothing to forward.
    }
    return {};
  }

  /**
   * Lenient wrapper: collapses "no such document" and "API unreachable" back into `null`.
   * Only for surfaces that genuinely degrade (theme assets, prefetch hints, i18n dictionary).
   * Anything that decides whether a PAGE exists must use {@link serverFetchJsonOutcome}.
   */
  static async serverFetchJson(path: string): Promise<unknown> {
    return (await ServerApi.serverFetchJsonOutcome(path)).value;
  }

  static async serverFetchJsonOutcome(path: string): Promise<ServerFetchOutcome<unknown>> {
    const requestPath = ServerApi.AdminUrlUtils(path);
    if (!requestPath) {
      if (ServerApiConfig.DEBUG_SERVER_FETCH) {
        console.warn(`[frontend] Skipping fetch due to invalid path: ${String(path)}`);
      }
      return ServerFetchOutcome.resolved<unknown>(null);
    }

    const prefixes = ServerApiHost.transport().prefixes();
    const forwardedHeaders = await ServerApi.buildForwardedAuthHeaders();
    let lastError: unknown = null;
    let answered = false;

    for (const prefix of prefixes) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), ServerApiConfig.SERVER_FETCH_TIMEOUT_MS);
      try {
        const url = /^https?:\/\//i.test(requestPath) ? requestPath : `${prefix}${requestPath}`;
        const response = await ServerApiInflight.track(() => ServerApiHost.transport().fetch(url, { cache: 'no-store', signal: controller.signal, headers: forwardedHeaders }));
        if (!response.ok) {
          // Only a status that is a real answer (404, 403, …) counts as "the API says there is
          // nothing here". A 429/5xx means it could not serve us — never treat that as absence.
          if (!ServerApiErrors.isUnavailableStatus(response.status)) {
            answered = true;
          } else {
            lastError = new Error(`API responded ${response.status} ${response.statusText}`.trim());
          }
          ServerApi.discard(response);
          continue;
        }
        answered = true;
        return ServerFetchOutcome.resolved<unknown>(await response.json());
      } catch (error) {
        ServerApiErrors.rethrowIfControlFlowSignal(error);
        lastError = error;
      } finally {
        clearTimeout(timeout);
      }
    }

    if (answered) return ServerFetchOutcome.resolved<unknown>(null);

    ServerApiErrors.reportTransportFailure('fetch', requestPath, lastError);
    return ServerFetchOutcome.unreachable<unknown>(lastError);
  }

  /** Lenient wrapper — see {@link serverFetchJson}. */
  static async serverFetchResponse(path: string, requestInit?: RequestInit): Promise<Response | null> {
    return (await ServerApi.serverFetchResponseOutcome(path, requestInit)).value;
  }

  static async serverFetchResponseOutcome(
    path: string,
    requestInit?: RequestInit,
    options: { forwardOperatorSession?: boolean } = {},
  ): Promise<ServerFetchOutcome<Response>> {
    const requestPath = ServerApi.AdminUrlUtils(path);
    if (!requestPath) {
      if (ServerApiConfig.DEBUG_SERVER_FETCH) {
        console.warn(`[frontend] Skipping response fetch due to invalid path: ${String(path)}`);
      }
      return ServerFetchOutcome.resolved<Response>(null);
    }

    const prefixes = ServerApiHost.transport().prefixes();
    const forwardedHeaders = await ServerApi.buildForwardedAuthHeaders(options);
    let lastError: unknown = null;
    let lastResponse: Response | null = null;

    for (const prefix of prefixes) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), ServerApiConfig.SERVER_FETCH_TIMEOUT_MS);
      try {
        const url = /^https?:\/\//i.test(requestPath) ? requestPath : `${prefix}${requestPath}`;
        const response = await ServerApiInflight.track(() => ServerApiHost.transport().fetch(url, {
          ...requestInit,
          cache: requestInit?.cache ?? 'no-store',
          signal: controller.signal,
          headers: ServerApi.mergeHeaders(forwardedHeaders, requestInit?.headers),
        }));
        if (!response.ok) {
          // Only the response handed back is read by anyone; every other one is released here.
          if (lastResponse) ServerApi.discard(lastResponse);
          lastResponse = response;
          // A 429/5xx is not an answer about this document — keep looking, and if no prefix ever
          // answers, report unreachable rather than handing back a status callers read as "absent".
          if (ServerApiErrors.isUnavailableStatus(response.status)) {
            lastError = new Error(`API responded ${response.status} ${response.statusText}`.trim());
            ServerApi.discard(response);
            lastResponse = null;
          }
          continue;
        }
        if (lastResponse) ServerApi.discard(lastResponse);
        return ServerFetchOutcome.resolved<Response>(response);
      } catch (error) {
        ServerApiErrors.rethrowIfControlFlowSignal(error);
        lastError = error;
      } finally {
        clearTimeout(timeout);
      }
    }

    // A non-OK response is still the API answering — hand it back rather than claiming unreachable.
    if (lastResponse) return ServerFetchOutcome.resolved<Response>(lastResponse);

    ServerApiErrors.reportTransportFailure('fetch response', requestPath, lastError);
    return ServerFetchOutcome.unreachable<Response>(lastError);
  }

  /** Lenient wrapper — see {@link serverFetchJson}. */
  /**
   * Merge caller headers over the forwarded ones, for any `HeadersInit`.
   *
   * `{ ...headers }` was the bug: a `Headers` instance has no own enumerable properties, so
   * spreading one yields `{}`. The same-origin `/api` proxy builds a real `Headers` — content-type,
   * cookie, the CSRF token — and every one of them was dropped on the way upstream, silently and
   * only for the callers that passed a `Headers` rather than a plain object. A POST arrived with no
   * content type and no session.
   */
  static mergeHeaders(base: Record<string, string>, extra?: HeadersInit): Record<string, string> {
    const merged: Record<string, string> = { ...base };
    if (!extra) return merged;

    // `new Headers(...)` normalises all three accepted shapes — instance, array of pairs, object.
    new Headers(extra).forEach((value, key) => {
      merged[key] = value;
    });
    return merged;
  }

  static async serverFetchInternalResponse(path: string, requestInit?: RequestInit): Promise<Response | null> {
    return (await ServerApi.serverFetchInternalResponseOutcome(path, requestInit)).value;
  }

  static async serverFetchInternalResponseOutcome(path: string, requestInit?: RequestInit): Promise<ServerFetchOutcome<Response>> {
    const requestPath = ServerApi.AdminUrlUtils(path);
    if (!requestPath) {
      if (ServerApiConfig.DEBUG_SERVER_FETCH) {
        console.warn(`[frontend] Skipping internal response fetch due to invalid path: ${String(path)}`);
      }
      return ServerFetchOutcome.resolved<Response>(null);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ServerApiConfig.SERVER_FETCH_TIMEOUT_MS);

    try {
      const baseUrl = ServerApiHost.transport().internalBase();
      const normalizedPath = requestPath.startsWith(ApiVersionUtils.prefix())
        ? requestPath
        : `${ApiVersionUtils.prefix()}${requestPath}`;
      // Same forwarded headers as the other two paths. This one bypassed the builder, so the
      // internal fetch — the one `/system/frontend` prefers — carried no host and was the first to 404.
      const forwardedHeaders = await ServerApi.buildForwardedAuthHeaders();
      const response = await ServerApiInflight.track(() => ServerApiHost.transport().fetch(`${baseUrl}${normalizedPath}`, {
        ...requestInit,
        cache: requestInit?.cache ?? 'no-store',
        signal: controller.signal,
        headers: ServerApi.mergeHeaders(forwardedHeaders, requestInit?.headers),
      }));
      return ServerFetchOutcome.resolved<Response>(response);
    } catch (error) {
      ServerApiErrors.rethrowIfControlFlowSignal(error);
      ServerApiErrors.reportTransportFailure('internal response fetch', requestPath, error);
      return ServerFetchOutcome.unreachable<Response>(error);
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Releases a response nobody will read. An unread body keeps its connection to the api checked
   * out until the garbage collector finds it, so every 404 or 5xx a fallback loop moved past held a
   * socket the next request could have reused.
   */
  static discard(response: Response): void {
    ResponseDrain.discard(response);
  }

  private static AdminUrlUtils(path: unknown): string | null {
    if (typeof path !== 'string') return null;
    const normalized = path.trim();
    if (!normalized || normalized === 'undefined' || normalized === 'null') return null;
    return normalized;
  }
}
