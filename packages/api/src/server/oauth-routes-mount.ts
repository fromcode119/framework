import express from 'express';
import { PluginManager, TenantMembershipService, TenantRegistryService, TenantResolverService } from '@fromcode119/core';
import { McpToolRegistry } from '@fromcode119/mcp';
import { UserPermissionChecker } from '@fromcode119/auth';
import { OAuthRouter } from '@api/routes/oauth-routes';
import { IOAuthRoutesContext } from '@api/routes/interfaces/oauth-routes-context.interface';
import { IOAuthGrantSigner } from '@api/controllers/oauth/interfaces/oauth-grant-signer.interface';

/**
 * Wires the OAuth authorization server into the api: its endpoints under the api prefix, and its
 * discovery documents at the root of every host. One context for both, so they read one registry.
 */
export class OAuthRoutesMount {
  private readonly context: IOAuthRoutesContext;

  constructor(manager: PluginManager, auth: IOAuthGrantSigner & { guard(roles?: string[]): any }, registry: McpToolRegistry) {
    const db = (manager as any).db;
    this.context = {
      registry,
      db,
      auth,
      extensionName: (slug: string) => manager.getPlugins().find((plugin) => plugin.manifest.slug === slug)?.manifest.name || '',
      tenants: new TenantRegistryService(db, TenantResolverService.shared(db)),
      memberships: new TenantMembershipService(db),
      permissions: new UserPermissionChecker(db),
    };
  }

  /** The endpoints under the api prefix (`api`), the discovery documents at the root of every host (`app`). */
  mount(api: express.Router, app: express.Application): void {
    api.use(OAuthRouter.create(this.context));
    app.use(OAuthRouter.wellKnown(this.context));
  }
}
