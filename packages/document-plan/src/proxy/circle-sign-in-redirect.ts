import { CircleRecognition, CircleSignInConstants, CircleSignInPaths, CookieConstants } from '@fromcode119/core/client';
import { CircleSessionProbe } from './circle-session-probe';
import { ISiteProxyVerdict } from '../interfaces/site-proxy-verdict.interface';
import { IProxyRequest } from '../interfaces/proxy-request.interface';
import { IApiTransport } from '../interfaces/api-transport.interface';

/**
 * Whether this page view first goes through the circle's shared sign-in, and where. Only a person
 * opening a page does: not a prefetch, a script's request, a file or a search engine.
 *
 * Decided here, before the page is rendered, so a recognised visitor never sees the signed-out page
 * first. The api does everything else and sends the visitor back to the address they asked for.
 */
export class CircleSignInRedirect {
  private static readonly ROBOT = /bot|crawl|spider|slurp|google-inspectiontool|googleother|facebookexternalhit|whatsapp/i;

  static async target(request: IProxyRequest, verdict: ISiteProxyVerdict, host: string, api: IApiTransport): Promise<string | null> {
    const circle = verdict.circle;
    if (!circle || !CircleSignInRedirect.isPersonOpeningPage(request)) return null;
    const path = `${request.pathname}${request.search}`;
    if (new URLSearchParams(request.search).has(CircleSignInConstants.SKIP_PARAM)) return null;
    const token = String(request.cookie(CookieConstants.CLIENT_AUTH_TOKEN) || '');
    const due = CircleSignInRedirect.isDue(request, circle, path, token)
      // Signed in here and already known to the circle: due only if that sign-in has ended meanwhile.
      || (Boolean(token) && request.cookie(CircleSignInConstants.SKIP_COOKIE) !== path
        && await CircleSessionProbe.hasEnded(host, api, token));
    if (!due) return null;
    return `${CircleSignInConstants.apiPath(CircleSignInConstants.ROUTES.GO)}?${new URLSearchParams({ [CircleSignInConstants.RETURN_PARAM]: path })}`;
  }

  private static isDue(request: IProxyRequest, circle: { siteId: string; recognition: string }, path: string, token: string): boolean {
    // A session another site of a shared parent domain wrote is no session here.
    const site = token ? CircleSignInPaths.siteOfToken(token) : '';
    const foreign = site !== '' && site !== circle.siteId;
    const signedIn = Boolean(token) && !foreign;
    // A sign-in the circle has not heard of yet is offered to it on the very next page.
    if (signedIn && request.cookie(CircleSignInConstants.LINKED_COOKIE) === null) return true;
    if (request.cookie(CircleSignInConstants.SKIP_COOKIE) === path) return false;
    if (CircleSignInPaths.isSignInPage(path)) return true;
    if (foreign) return true;
    // The page would show somebody signed in while the session itself is already gone.
    if (!token && request.cookie(CookieConstants.CLIENT_SESSION_MARKER) !== null) return true;
    return !signedIn && circle.recognition === CircleRecognition.IMMEDIATE.value
      && request.cookie(CircleSignInConstants.SEEN_COOKIE) === null;
  }

  private static isPersonOpeningPage(request: IProxyRequest): boolean {
    if (request.method !== 'GET') return false;
    const header = (name: string): string => request.header(name);
    if (header('sec-fetch-mode') !== 'navigate' || header('sec-fetch-dest') !== 'document') return false;
    if (/prefetch|prerender/i.test(`${header('sec-purpose')} ${header('purpose')}`)) return false;
    return !CircleSignInRedirect.ROBOT.test(header('user-agent'));
  }
}
