import express from 'express';
import { InternalServiceAuth, RouteConstants, TenantRegistryService, TenantRendererReader } from '@fromcode119/core';

/**
 * `GET /internal/site-renderers` — site id → the renderer that draws its pages on the server
 * (`node`, `compare` or `native`), for every site. What the storefront's warm-up reads, with the routing map,
 * to prepare the native sites before it takes visitors. Secret-only like the routing map: no secret
 * configured, nothing answers.
 */
export class SiteRenderersRouter {
  readonly router = express.Router();

  constructor(
    private readonly tenants: TenantRegistryService,
    private readonly renderers: TenantRendererReader,
  ) {
    this.router.get(RouteConstants.SEGMENTS.INTERNAL_SITE_RENDERERS, (req, res) => { void this.list(req, res); });
  }

  private async list(req: express.Request, res: express.Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    if (!InternalServiceAuth.isConfigured() || !InternalServiceAuth.authorize(req.headers[InternalServiceAuth.HEADER])) {
      res.status(401).json({ error: 'internal_secret_required' });
      return;
    }
    const tenants = await this.tenants.list();
    res.json({ renderers: await this.renderers.read(tenants.map((tenant) => tenant.id)) });
  }
}
