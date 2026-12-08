import { CoercionUtils } from '@fromcode119/core';
import { McpTokenService } from '@api/controllers/mcp/mcp-token-service';
import { McpTokenView } from '@api/controllers/mcp/mcp-token-view';

/**
 * A person's OWN connected apps, for their account page: the apps they allowed on this site, and a way
 * to disconnect each. Anyone signed in may use it, and it only ever answers about the caller — the
 * person comes from the session, never from the request, so nobody can list or end another's apps.
 * An administrator sees everyone's in Settings → Integrations; this is the same list narrowed to one.
 */
export class OAuthConnectionsController {
  constructor(
    private readonly tokens: McpTokenService,
    private readonly memberships: { isPlatformAdminAccount(userId: string): Promise<boolean> },
  ) {}

  async list(req: any, res: any): Promise<void> {
    const site = (await McpTokenView.for(req, this.memberships)).tenantId;
    const apps = await this.tokens.connectionsOf(Number(req?.user?.id || 0), site);
    res.json({ apps: apps.map((app) => ({ id: app.tokenId, name: app.client?.name || app.label, scopes: app.scopes, connectedAt: app.createdAt, lastUsedAt: app.lastUsedAt })) });
  }

  async disconnect(req: any, res: any): Promise<void> {
    const site = (await McpTokenView.for(req, this.memberships)).tenantId;
    const done = await this.tokens.revokeConnection(CoercionUtils.toString(req?.params?.tokenId), Number(req?.user?.id || 0), site);
    if (!done) {
      res.status(404).json({ error: 'not_found', error_description: 'No such connected app on your account.' });
      return;
    }
    res.json({ disconnected: true });
  }
}
