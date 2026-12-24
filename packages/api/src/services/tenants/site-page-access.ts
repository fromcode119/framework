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

    let asked = SitePageAccess.withPreview(SitePreviewLandingPath.normalize(path));
    for (let hop = 0; hop <= SitePageAccess.MAX_HOPS; hop += 1) {
      const response = await fetch(SitePageAccess.reachable(base, asked), {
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
        const target = new URL(next, new URL(asked, base));
        // Off the site is somebody else's page: never followed.
        if (target.host !== base.host) return null;
        asked = `${target.pathname}${target.search}`;
        continue;
      }
      if (!response.ok || !String(response.headers.get('content-type')).includes('text/html')) {
        void response.body?.cancel();
        return null;
      }
      const html = await response.text();
      if (html.length > SitePageAccess.MAX_BYTES) return null;
      const shown = new URL(asked, base);
      return { url: shown.href, path: shown.pathname, html };
    }
    return null;
  }

  /** A draft answers only to a page asked for as a preview. */
  private static withPreview(path: string): string {
    const url = new URL(path, 'http://site.invalid');
    url.searchParams.set(EditorSessionParams.PREVIEW, '1');
    return `${url.pathname}${url.search}`;
  }

  /** The storefront inside the deployment when it says where that runs, else the site's public address. */
  private static reachable(base: URL, path: string): string {
    const inside = ApplicationUrlUtils.readAppInternalBaseUrlFromEnvironment(ApplicationUrlUtils.FRONTEND_APP);
    return new URL(path, inside || base).href;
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
