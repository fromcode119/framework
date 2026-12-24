import { Request } from 'express';
import { ApplicationUrlUtils, CoercionUtils, CookieConstants, EditorSessionParams, RequestContextUtils, SiteBaseUrl, SitePreviewGrantService, TenantResolverService } from '@fromcode119/core';
import { SitePreviewLandingPath } from '@api/services/tenants/site-preview-landing-path';
import { SitePreviewService } from '@api/services/tenants/site-preview-service';

/**
 * The current site's own pages, for code in this process that acts for a signed-in person.
 *
 * It asks the storefront for the page exactly as a visitor's browser does, so what comes back is what the
 * site shows. Somebody who may preview the site carries a preview session, and then a draft and a site that
 * is not published yet answer too; everybody else gets what any visitor gets.
 */
export class SitePageAccess {
  private static readonly TIMEOUT_MS = 15_000;
  private static readonly MAX_HOPS = 3;
  private static readonly MAX_BYTES = 6_000_000;
  /** Kept shorter than the session itself, so one handed out here is never about to end. */
  private static readonly SESSION_KEEP_MS = SitePreviewGrantService.SESSION_TTL_MS / 2;

  private readonly sessions = new Map<string, { token: string; until: number }>();

  constructor(
    private readonly tenants: Pick<TenantResolverService, 'resolveById'>,
    private readonly previews: Pick<SitePreviewService, 'openSession'>,
  ) {}

  /** The page at `path`, or null when the site has none there. */
  async read(req: Request, path: string): Promise<{ url: string; path: string; html: string } | null> {
    const site = await SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP);
    if (!site) return null;
    const base = new URL(site);
    const cookie = await this.previewCookie(req);

    let asked = SitePageAccess.on(base, new URL(SitePreviewLandingPath.normalize(path), base));
    // A draft answers only to a page asked for as a preview.
    asked.searchParams.set(EditorSessionParams.PREVIEW, '1');
    for (let hop = 0; hop <= SitePageAccess.MAX_HOPS; hop += 1) {
      const response = await fetch(SitePageAccess.on(SitePageAccess.origin(base), asked), {
        redirect: 'manual',
        signal: AbortSignal.timeout(SitePageAccess.TIMEOUT_MS),
        headers: {
          accept: 'text/html', host: base.host, 'x-forwarded-host': base.host, 'x-forwarded-proto': base.protocol.replace(':', ''),
          'accept-language': CoercionUtils.toString(req.headers['accept-language']), ...(cookie ? { cookie } : {}),
        },
      });
      const next = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && next) {
        void response.body?.cancel();
        const target = new URL(next, asked);
        // Off the site is somebody else's page: never followed.
        if (target.host !== base.host) return null;
        asked = SitePageAccess.on(base, target);
        continue;
      }
      if (!response.ok || !String(response.headers.get('content-type')).includes('text/html')) {
        void response.body?.cancel();
        return null;
      }
      const html = await SitePageAccess.text(response);
      return html === null ? null : { url: asked.href, path: asked.pathname, html };
    }
    return null;
  }

  /**
   * The same page on `origin`, whatever host `page` names.
   *
   * Its parts are set, never read again as an address: a path such as `/.//elsewhere.example` comes out of
   * the parser as `//elsewhere.example`, which read once more is another host.
   */
  private static on(origin: URL, page: URL): URL {
    const url = new URL(origin.origin);
    url.pathname = page.pathname;
    url.search = page.search;
    return url;
  }

  /** The storefront inside the deployment when it says where that runs, else the site's public address. */
  private static origin(base: URL): URL {
    const inside = ApplicationUrlUtils.readAppInternalBaseUrlFromEnvironment(ApplicationUrlUtils.FRONTEND_APP);
    return inside ? new URL(inside) : base;
  }

  /** The page's text, or null once it is longer than a page is: the rest is not read. */
  private static async text(response: Response): Promise<string | null> {
    if (!response.body) return '';
    const decoder = new TextDecoder();
    let size = 0;
    let html = '';
    // Leaving the loop closes the stream.
    for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.byteLength;
      if (size > SitePageAccess.MAX_BYTES) return null;
      html += decoder.decode(part, { stream: true });
    }
    return html + decoder.decode();
  }

  private async previewCookie(req: Request): Promise<string> {
    const tenantId = CoercionUtils.toString(RequestContextUtils.getTenantId());
    const userId = CoercionUtils.toString((req as Request & { user?: { id?: unknown } }).user?.id);
    if (!tenantId || !userId) return '';
    const key = `${tenantId} ${userId}`;
    const now = Date.now();
    for (const [held, session] of this.sessions) if (session.until <= now) this.sessions.delete(held);
    let token = this.sessions.get(key)?.token;
    if (token === undefined) {
      const site = await this.tenants.resolveById(tenantId);
      token = site ? await this.previews.openSession(site, userId) : '';
      if (token) this.sessions.set(key, { token, until: now + SitePageAccess.SESSION_KEEP_MS });
    }
    return token ? `${CookieConstants.SITE_PREVIEW}=${token}` : '';
  }
}
