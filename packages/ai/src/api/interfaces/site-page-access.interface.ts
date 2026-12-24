import { Request } from 'express';
import { ISitePage } from '@ai/api/interfaces/site-page.interface';

/**
 * The site's own pages, read as the signed-in person: drafts and an unpublished site too, when they may see them.
 *
 * Supplied by the `api` package at runtime (`ai` must not import it).
 */
export interface ISitePageAccess {
  /** The page at a path of the site, or null when the site has none there. */
  read(req: Request, path: string): Promise<ISitePage | null>;
}
