import express from 'express';
import { CacheManager } from '@fromcode119/cache';
import { InternalServiceAuth, RouteConstants } from '@fromcode119/core';

/**
 * `GET` and `POST /internal/open-pages` `{ pages: [...] }` — the public pages visitors open most, which the storefront
 * keeps ready. It holds them in memory only, so it leaves the list here and reads it back when it starts: the first
 * visitor after an update then finds the page made. The list is the storefront's own and is not read here; it holds
 * addresses and how they were asked for, nothing of who asked. Secret-only like the routing map.
 */
export class OpenPagesRouter {
  static readonly STORE_KEY = 'storefront:open-pages';
  /** As long as the storefront keeps a page nobody opens (`UNSEEN` in `ready_pages.rs`). */
  static readonly KEPT_SECONDS = 24 * 60 * 60;
  /** As many as the storefront sends (`SAVED` in `ready_pages.rs`). */
  static readonly MAX_PAGES = 400;

  readonly router = express.Router();

  constructor(private readonly store: Pick<CacheManager, 'get' | 'set'>) {
    this.router.get(RouteConstants.SEGMENTS.INTERNAL_OPEN_PAGES, (req, res) => { void this.read(req, res); });
    this.router.post(RouteConstants.SEGMENTS.INTERNAL_OPEN_PAGES, express.json(), (req, res) => { void this.keep(req, res); });
  }

  private authorized(req: express.Request, res: express.Response): boolean {
    res.setHeader('Cache-Control', 'no-store');
    if (InternalServiceAuth.isConfigured() && InternalServiceAuth.authorize(req.headers[InternalServiceAuth.HEADER])) return true;
    res.status(401).json({ error: 'internal_secret_required' });
    return false;
  }

  private async read(req: express.Request, res: express.Response): Promise<void> {
    if (!this.authorized(req, res)) return;
    try {
      const pages = await this.store.get(OpenPagesRouter.STORE_KEY);
      res.json({ pages: Array.isArray(pages) ? pages : [] });
    } catch {
      res.status(503).json({ error: 'open_pages_unavailable' });
    }
  }

  private async keep(req: express.Request, res: express.Response): Promise<void> {
    if (!this.authorized(req, res)) return;
    const pages = (req.body as { pages?: unknown } | undefined)?.pages;
    if (!Array.isArray(pages) || pages.length > OpenPagesRouter.MAX_PAGES) {
      res.status(400).json({ error: 'pages_required' });
      return;
    }
    try {
      await this.store.set(OpenPagesRouter.STORE_KEY, pages, OpenPagesRouter.KEPT_SECONDS);
      res.json({ ok: true });
    } catch {
      res.status(503).json({ error: 'open_pages_unavailable' });
    }
  }
}
