import type { NextRequest } from 'next/server';
import { CircleRecognition, CircleSignInConstants, CircleSignInPaths, CookieConstants } from '@fromcode119/core/client';
import { CircleSessionProbe } from '@/lib/document/circle-session-probe';
import type { ISiteProxyVerdict } from '@/lib/document/interfaces/site-proxy-verdict.interface';

/**
 * Whether this page view first goes through the circle's shared sign-in, and where. Only a person
 * opening a page does: not a prefetch, a script's request, a file or a search engine.
 *
 * Decided here, before the page is rendered, so a recognised visitor never sees the signed-out page
 * first. The api does everything else and sends the visitor back to the address they asked for.
 */
export class CircleSignInRedirect {
  private static readonly ROBOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp/i;

  static async target(request: NextRequest, verdict: ISiteProxyVerdict, host: string, apiBase: string): Promise<string | null> {
    const circle = verdict.circle;
    if (!circle || !CircleSignInRedirect.isPersonOpeningPage(request)) return null;
    const path = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    if (request.nextUrl.searchParams.has(CircleSignInConstants.SKIP_PARAM)) return null;
    const token = String(request.cookies.get(CookieConstants.CLIENT_AUTH_TOKEN)?.value || '');
    const due = CircleSignInRedirect.isDue(request, circle, path, token)
      // Signed in here and already known to the circle: due only if that sign-in has ended meanwhile.
      || (Boolean(token) && request.cookies.get(CircleSignInConstants.SKIP_COOKIE)?.value !== path
        && await CircleSessionProbe.hasEnded(host, apiBase, token));
    if (!due) return null;
    return `${CircleSignInConstants.apiPath(CircleSignInConstants.ROUTES.GO)}?${new URLSearchParams({ [CircleSignInConstants.RETURN_PARAM]: path })}`;
  }

  private static isDue(request: NextRequest, circle: { siteId: string; recognition: string }, path: string, token: string): boolean {
    // A session another site of a shared parent domain wrote is no session here.
    const site = token ? CircleSignInPaths.siteOfToken(token) : '';
    const foreign = site !== '' && site !== circle.siteId;
    const signedIn = Boolean(token) && !foreign;
    // A sign-in the circle has not heard of yet is offered to it on the very next page.
    if (signedIn && !request.cookies.get(CircleSignInConstants.LINKED_COOKIE)) return true;
    if (request.cookies.get(CircleSignInConstants.SKIP_COOKIE)?.value === path) return false;
    if (CircleSignInPaths.isSignInPage(path)) return true;
    if (foreign) return true;
    // The page would show somebody signed in while the session itself is already gone.
    if (!token && request.cookies.get(CookieConstants.CLIENT_SESSION_MARKER)) return true;
    return !signedIn && circle.recognition === CircleRecognition.IMMEDIATE.value
      && !request.cookies.get(CircleSignInConstants.SEEN_COOKIE);
  }

  private static isPersonOpeningPage(request: NextRequest): boolean {
    if (request.method !== 'GET') return false;
    const header = (name: string): string => String(request.headers.get(name) || '');
    if (header('sec-fetch-mode') !== 'navigate' || header('sec-fetch-dest') !== 'document') return false;
    if (/prefetch|prerender/i.test(`${header('sec-purpose')} ${header('purpose')}`)) return false;
    return !CircleSignInRedirect.ROBOT.test(header('user-agent'));
  }
}
