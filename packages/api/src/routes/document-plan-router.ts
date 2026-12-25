import path from 'node:path';
import { RequestListener } from 'node:http';
import express from 'express';
import { InternalServiceAuth, Logger, NetworkAddressUtils, RouteConstants } from '@fromcode119/core';
import { ForwardedVisitor, IDocumentKey, InProcessApiTransport, IPlannedDocument, IRequestContext, LocalePackCopy, PayloadFingerprint, RequestScope, ServerApiHost, StorefrontDocumentPlanning } from '@fromcode119/document-plan';

/**
 * `POST /internal/document-plan` — a storefront page's plan, decided here instead of in the storefront: the body
 * names the path and query the visitor asked for and the headers that decide the site and the visitor
 * (`{ path, headers }`). The api answers its own calls in process (`InProcessApiTransport` over this application),
 * so a plan costs no round trip over the network.
 *
 * Answers 200 with `{ plan, render, headers }` and `x-fc-document-plan: 1` when the address is a document to draw.
 * Asked with `kind: 'key'`, it answers only what a cached copy takes, `{ cacheKey, headers }` with
 * `x-fc-document-plan: key`, which resolves nothing; a request no cached copy may serve is planned in that same call
 * and answered as a plan (`StorefrontDocumentPlanning.keyOrPlan`), since its plan is the next thing asked. An address that is no
 * document to draw (a redirect, a 400, the holding page, a miss) is answered as the visitor is to get it, `{ answer }`
 * (`IVisitorAnswer`) with `x-fc-document-plan: answer`, so the front needs nobody else for it; so is a root file the
 * storefront answers itself (robots, sitemap, a well-known or plugin-declared file, the site icons: `StorefrontOwnFiles`). Either answers 204 only
 * for an address that is no page here at all (a page of its own), which the storefront then answers itself. The headers the document is to leave with travel in the BODY: this response's own headers are the api's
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

  /** The mark on an answer the visitor gets as it stands. */
  static readonly ANSWER = 'answer';

  /** The mark on an answer begun before its plan was ready, and the document's headers on it (their JSON, in hex). */
  static readonly OPENED = 'opened';
  static readonly OPENED_HEADERS = 'X-Fc-Document-Headers';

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
      const outcome = req.body?.kind === 'key'
        ? await StorefrontDocumentPlanning.keyOrPlan(visitor, this.storefrontCopy(), req.body?.opening === true ? (headers) => DocumentPlanRouter.open(res, headers) : undefined)
        : await StorefrontDocumentPlanning.plan(visitor, this.storefrontCopy());
      if (!outcome) {
        res.status(204).end();
        return;
      }
      if (outcome.answer) {
        DocumentPlanRouter.reply(res, { answer: outcome.answer }, DocumentPlanRouter.ANSWER);
        return;
      }
      const document = outcome.document as IDocumentKey | IPlannedDocument;
      if ('cacheKey' in document) {
        DocumentPlanRouter.reply(res, document, 'key');
        return;
      }
      DocumentPlanRouter.reply(res, DocumentPlanRouter.planned(document, req.body?.dictionaries));
    } catch (error) {
      this.logger.error(`planning ${visitor.url.pathname} failed: ${String((error as Error)?.message || error)}`);
      if (!res.headersSent) res.status(500).json({ error: 'plan_failed' });
      // Already opened: an answer that is no plan tells the caller the rest is not coming.
      else res.end('{}');
    }
  }

  /**
   * The page is certain and its plan is not ready yet: this answer begins, with the headers the document is to leave
   * with, so the caller can begin the visitor's (`opening: true` in the body asks for it). The plan follows as the body.
   */
  private static open(res: express.Response, headers: Record<string, string>): void {
    if (res.headersSent) return;
    res.setHeader('X-Fc-Document-Plan', DocumentPlanRouter.OPENED);
    res.setHeader(DocumentPlanRouter.OPENED_HEADERS, Buffer.from(JSON.stringify(headers)).toString('hex'));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.flushHeaders();
  }

  /**
   * The plan as the caller takes it. A caller that says which dictionaries it holds (`dictionaries`, by name) gets the
   * site's translations beside the plan, under a name made of their content, and their text only when it does not hold
   * them: about a megabyte that seldom changes, otherwise written and read again for every page. Any other caller gets
   * the plan whole.
   */
  private static planned(document: IPlannedDocument, held: unknown): Record<string, unknown> {
    const answer = { ...document.answer, headers: document.headers, markdown: document.markdown };
    const { translations, ...plan } = document.answer.plan;
    if (!Array.isArray(held) || !translations || typeof translations !== 'object') return answer;
    const name = Buffer.from(PayloadFingerprint.of(translations), 'base64url').toString('hex');
    return { ...answer, plan, dictionary: held.includes(name) ? { name } : { name, value: translations } };
  }

  /** `res.end`, not `res.send`, which hashes the whole plan into an ETag that nobody asks for again. */
  private static reply(res: express.Response, body: unknown, mark = '1'): void {
    if (!res.headersSent) {
      res.setHeader('X-Fc-Document-Plan', mark);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify(body));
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
