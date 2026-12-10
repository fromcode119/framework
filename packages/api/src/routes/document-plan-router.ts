import path from 'node:path';
import { RequestListener } from 'node:http';
import express from 'express';
import { InternalServiceAuth, Logger, NetworkAddressUtils, RouteConstants } from '@fromcode119/core';
import { ForwardedVisitor, InProcessApiTransport, IRequestContext, LocalePackCopy, RequestScope, ServerApiHost, StorefrontDocumentPlanning } from '@fromcode119/document-plan';

/**
 * `POST /internal/document-plan` — a storefront page's plan, decided here instead of in the storefront: the body
 * names the path and query the visitor asked for and the headers that decide the site and the visitor
 * (`{ path, headers }`). The api answers its own calls in process (`InProcessApiTransport` over this application),
 * so a plan costs no round trip over the network.
 *
 * Answers 200 with `{ plan, render, headers }` and `x-fc-document-plan: 1` when the address is a document to draw.
 * Asked with `kind: 'key'`, it answers only what a cached copy takes, `{ cacheKey, headers }` with
 * `x-fc-document-plan: key`, which resolves nothing (`StorefrontDocumentPlanning.key`). Either answers
 * 204 for anything else (a redirect, the holding page, a page of its own, a miss), which the storefront then answers
 * itself. The headers the document is to leave with travel in the BODY: this response's own headers are the api's
 * (its cookies, its CORS, its `noindex`), and none of them belongs on a page. Secret-only: a plan carries what was
 * prefetched for the visitor's cookie.
 */
export class DocumentPlanRouter {
  readonly router = express.Router();

  /** A call outside a planned request has no visitor; reading one is an error, never a guess. */
  private static readonly NO_VISITOR: IRequestContext = {
    cookie: () => Promise.reject(new Error('No visitor request: a document plan runs inside RequestScope.run')),
    header: () => Promise.reject(new Error('No visitor request: a document plan runs inside RequestScope.run')),
  };

  private readonly logger = new Logger({ namespace: 'document-plan' });
  private copy: LocalePackCopy | null = null;

  constructor(app: RequestListener) {
    // Every call a plan makes is marked as made for the visitor being planned (`InProcessApiTransport.callerOf`), so
    // the api's rate limits count it against that visitor and not against one bucket every page shares.
    const transport = new InProcessApiTransport(app, () => RequestScope.context()?.address?.() ?? '');
    ServerApiHost.configure({ transport, context: DocumentPlanRouter.NO_VISITOR, isControlFlow: () => false });
    this.router.post(RouteConstants.SEGMENTS.INTERNAL_DOCUMENT_PLAN, (req, res) => { void this.plan(req, res); });
  }

  private async plan(req: express.Request, res: express.Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store, no-transform');
    if (!InternalServiceAuth.isConfigured() || !InternalServiceAuth.authorize(req.headers[InternalServiceAuth.HEADER])) {
      res.status(401).json({ error: 'internal_secret_required' });
      return;
    }
    const visitor = ForwardedVisitor.of(req.body?.path, req.body?.headers, DocumentPlanRouter.visitorAddress(req));
    if (!visitor) {
      res.status(400).json({ error: 'path_required' });
      return;
    }
    try {
      if (req.body?.kind === 'key') {
        const keyed = await StorefrontDocumentPlanning.key(visitor);
        if (!keyed) {
          res.status(204).end();
          return;
        }
        res.setHeader('X-Fc-Document-Plan', 'key');
        res.type('application/json').send(JSON.stringify(keyed));
        return;
      }
      const planned = await StorefrontDocumentPlanning.plan(visitor, this.storefrontCopy());
      if (!planned) {
        res.status(204).end();
        return;
      }
      res.setHeader('X-Fc-Document-Plan', '1');
      res.type('application/json').send(JSON.stringify({ ...planned.answer, headers: planned.headers }));
    } catch (error) {
      this.logger.error(`planning ${visitor.url.pathname} failed: ${String((error as Error)?.message || error)}`);
      if (!res.headersSent) res.status(500).json({ error: 'plan_failed' });
    }
  }

  /**
   * The visitor's address, resolved exactly as it would be had the visitor's request reached the api through the
   * storefront: this call's own peer (the storefront), the proxy chain the storefront forwards in `x-forwarded-for`,
   * the api's `trust proxy` rule over both, then a known edge provider's own client header.
   */
  private static visitorAddress(req: express.Request): string {
    const forwarded = (req.body?.headers ?? {}) as Record<string, unknown>;
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(forwarded)) if (typeof value === 'string') headers[name.toLowerCase()] = value;
    const asVisitor = Object.create(req, { headers: { value: headers } }) as express.Request;
    return NetworkAddressUtils.resolveClientIp(asVisitor);
  }

  /** The storefront's own language packs, read once from the storefront package beside this one. */
  private storefrontCopy(): LocalePackCopy {
    this.copy ??= LocalePackCopy.fromDirectory(path.join(path.dirname(require.resolve('@fromcode119/frontend/package.json')), 'i18n'));
    return this.copy;
  }
}
