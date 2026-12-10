import { CircleSignInConstants, CookieConstants } from '@fromcode119/core/client';
import { ResponseDrain } from '../server-api/response-drain';
import { ServerApiConfig } from '../server-api/server-api-config';
import { IApiTransport } from '../interfaces/api-transport.interface';

/**
 * Whether a signed-in visitor's session on a circle site is still accepted. A sign-out on another
 * site of the circle ends it in the database, and only the api knows: without asking, the next page
 * here would still look signed in.
 *
 * Asked once per session per window. An api that cannot be reached answers "still accepted": every
 * request the page makes is verified there anyway.
 */
export class CircleSessionProbe {
  private static readonly TTL_MS = 5_000;
  private static readonly LIMIT = 5_000;

  private static readonly cache = new Map<string, { ended: boolean; at: number }>();

  static async hasEnded(host: string, api: IApiTransport, token: string): Promise<boolean> {
    if (!host || !api.internalBase() || !token) return false;
    const key = `${host} ${token}`;
    const cached = CircleSessionProbe.cache.get(key);
    if (cached && Date.now() - cached.at < CircleSessionProbe.TTL_MS) return cached.ended;
    const ended = await CircleSessionProbe.ask(host, api, token);
    if (CircleSessionProbe.cache.size >= CircleSessionProbe.LIMIT) CircleSessionProbe.cache.clear();
    CircleSessionProbe.cache.set(key, { ended, at: Date.now() });
    return ended;
  }

  private static async ask(host: string, api: IApiTransport, token: string): Promise<boolean> {
    try {
      const response = await api.fetch(`${api.internalBase().replace(/\/+$/, '')}${CircleSignInConstants.apiPath(CircleSignInConstants.ROUTES.ALIVE)}`, {
        headers: { 'x-forwarded-host': host, host, cookie: `${CookieConstants.CLIENT_AUTH_TOKEN}=${encodeURIComponent(token)}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(ServerApiConfig.SERVER_FETCH_TIMEOUT_MS),
      });
      ResponseDrain.discard(response);
      return response.status === 401;
    } catch {
      return false;
    }
  }
}
