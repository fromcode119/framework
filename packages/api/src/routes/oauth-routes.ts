import express from 'express';
import { NetworkAddressUtils, OAuthPathConstants, RateLimiter } from '@fromcode119/core';
import { McpTokenService } from '@api/controllers/mcp/mcp-token-service';
import { McpTokenStore } from '@api/controllers/mcp/mcp-token-store';
import { OAuthClientRegistry } from '@api/controllers/oauth/oauth-client-registry';
import { OAuthCodeStore } from '@api/controllers/oauth/oauth-code-store';
import { OAuthConnectionsController } from '@api/controllers/oauth/oauth-connections-controller';
import { OAuthController } from '@api/controllers/oauth/oauth-controller';
import { OAuthMetadataController } from '@api/controllers/oauth/oauth-metadata-controller';
import { OAuthScopeCatalog } from '@api/controllers/oauth/oauth-scope-catalog';
import { OAuthTokenExchange } from '@api/controllers/oauth/oauth-token-exchange';
import { SessionOnlyRoute } from '@api/utils/session-only-route';
import { NotAppSessionRoute } from '@api/utils/not-app-session-route';
import { IOAuthRoutesContext } from '@api/routes/interfaces/oauth-routes-context.interface';

/**
 * The platform as an OAuth 2.1 authorization server for outside apps (see `OAuthController`).
 *
 * `create` is mounted under the api prefix; `wellKnown` at the ROOT of every host, where RFC 8414 and
 * RFC 9728 clients look. Every endpoint is rate limited per address: registration and the token
 * endpoint take no credential at all, so the limit is what stands between them and a loop.
 */
export class OAuthRouter {
  /** Per address per minute. A real sign-in uses one of each; these leave room for retries, not for a loop. */
  private static readonly REGISTER_PER_MINUTE = 10;
  private static readonly TOKEN_PER_MINUTE = 20;
  private static readonly AUTHORIZE_PER_MINUTE = 30;

  static create(context: IOAuthRoutesContext): express.Router {
    const router = express.Router();
    const scopes = OAuthRouter.scopes(context);
    const codes = new OAuthCodeStore(context.db);
    const controller = new OAuthController(
      new OAuthClientRegistry(context.auth), scopes, codes,
      new OAuthTokenExchange(codes, new McpTokenService(new McpTokenStore(context.db))),
      context.memberships, context.tenants, context.permissions,
    );
    const tokens = new McpTokenService(new McpTokenStore(context.db));
    const connections = new OAuthConnectionsController(tokens, context.memberships);
    // The consent is a PERSON's decision, by anyone signed in: the key can never do more than that
    // person's own account (every call checks it again), so an administrator connects more than a
    // customer. A KEY may not decide — it could grant itself a wider sibling.
    const person = [SessionOnlyRoute.guard, context.auth.guard(), NotAppSessionRoute.guard];
    const { AUTHORIZE, TOKEN, REGISTER, CONNECTIONS } = OAuthPathConstants.API;

    router.get(AUTHORIZE, person, OAuthRouter.limit('authorize', OAuthRouter.AUTHORIZE_PER_MINUTE), (req, res) => controller.describe(req, res));
    router.post(AUTHORIZE, person, OAuthRouter.limit('authorize', OAuthRouter.AUTHORIZE_PER_MINUTE), (req, res) => controller.decide(req, res));
    router.get(CONNECTIONS, person, (req, res) => connections.list(req, res));
    router.delete(`${CONNECTIONS}/:tokenId`, person, (req, res) => connections.disconnect(req, res));
    router.post(TOKEN, OAuthRouter.limit('token', OAuthRouter.TOKEN_PER_MINUTE), (req, res) => controller.token(req, res));
    router.post(REGISTER, OAuthRouter.limit('register', OAuthRouter.REGISTER_PER_MINUTE), (req, res) => controller.register(req, res));
    return router;
  }

  static wellKnown(context: IOAuthRoutesContext): express.Router {
    const router = express.Router();
    const metadata = new OAuthMetadataController(OAuthRouter.scopes(context));
    // `use`, not `get`: RFC 8414 §3.1 and RFC 9728 §3.1 put a resource's path AFTER the well-known
    // name (`/.well-known/oauth-protected-resource/api/mcp`), and this host has one answer for all.
    router.use(OAuthPathConstants.AUTHORIZATION_SERVER_METADATA, (req, res, next) => (req.method === 'GET' ? metadata.authorizationServer(req, res) : next()));
    router.use(OAuthPathConstants.PROTECTED_RESOURCE_METADATA, (req, res, next) => (req.method === 'GET' ? metadata.protectedResource(req, res) : next()));
    return router;
  }

  private static scopes(context: IOAuthRoutesContext): OAuthScopeCatalog {
    return new OAuthScopeCatalog({
      toolNames: (req) => context.registry.listTools({ req } as never).map((tool) => tool.tool),
      tools: (req) => context.registry.listTools({ req } as never).map((tool) => ({ name: tool.tool, permission: tool.permission })),
      extensionName: (slug) => context.extensionName(slug),
    });
  }

  private static limit(name: string, perMinute: number): express.RequestHandler {
    const limiter = new RateLimiter(perMinute, 60_000);
    return (req, res, next) => {
      if (limiter.check(`oauth-${name}:${NetworkAddressUtils.resolveClientIp(req) || 'unknown'}`)) return next();
      res.status(429).json({ error: 'slow_down', error_description: 'Too many requests. Wait a minute and try again.' });
    };
  }
}
