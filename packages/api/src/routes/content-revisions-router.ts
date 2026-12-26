import express from 'express';
import { InternalServiceAuth, RouteConstants, SiteContentRevision, StorefrontRendererRefreshService, TenantResolverService } from '@fromcode119/core';

/**
 * `GET /internal/content-revisions?host=…&host=…` — each host's site's content revision (`SiteContentRevision`). What
 * the storefront asks to learn which of the sites it keeps pages of changed: one question for all of them, answered
 * from memory, where asking for each site's page took a request for every site. A host of no site is left out.
 * `installs` counts the changes of the extensions themselves: a site's next page then needs a new program.
 * Secret-only like the routing map.
 */
export class ContentRevisionsRouter {
  /** As many as the storefront keeps pages of (`SITES` in `ready_pages.rs`). */
  static readonly MAX_HOSTS = 64;

  readonly router = express.Router();

  constructor(private readonly sites: Pick<TenantResolverService, 'resolveByHost'>) {
    this.router.get(RouteConstants.SEGMENTS.INTERNAL_CONTENT_REVISIONS, (req, res) => { void this.list(req, res); });
  }

  private async list(req: express.Request, res: express.Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    if (!InternalServiceAuth.isConfigured() || !InternalServiceAuth.authorize(req.headers[InternalServiceAuth.HEADER])) {
      res.status(401).json({ error: 'internal_secret_required' });
      return;
    }
    try {
      const revisions: Record<string, string> = {};
      for (const host of [req.query.host].flat().slice(0, ContentRevisionsRouter.MAX_HOSTS).map((value) => String(value ?? ''))) {
        const site = await this.sites.resolveByHost(host.split(':')[0]);
        if (site) revisions[host] = SiteContentRevision.current(site.id);
      }
      res.json({ revisions, installs: StorefrontRendererRefreshService.installs });
    } catch {
      res.status(503).json({ error: 'sites_unavailable' });
    }
  }
}
