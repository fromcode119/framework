import express from 'express';
import { TenantRegistryService, TenantRendererReader } from '@fromcode119/core';
import { SiteRenderersRouter } from '@api/routes/site-renderers-router';
import { DocumentPlanRouter } from '@api/routes/document-plan-router';

/**
 * What the storefront asks the api from inside the deployment, secret-only: which renderer draws each site (its
 * warm-up), and a page's plan (its native front), the latter answered in process through `app` itself.
 */
export class StorefrontInternalRoutesMount {
  constructor(private readonly db: any, private readonly tenants: TenantRegistryService) {}

  mount(api: express.Router, app: express.Application): void {
    api.use(new SiteRenderersRouter(this.tenants, new TenantRendererReader(this.db)).router);
    api.use(new DocumentPlanRouter(app).router);
  }
}
