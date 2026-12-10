import { IVisitorAnswer } from '../interfaces/visitor-answer.interface';
import { PublicRouteProxy } from '../proxy/public-route-proxy';
import { RobotsFile } from '../proxy/robots-file';
import { SiteIconFile } from '../proxy/site-icon-file';
import { VisitorAnswer } from './visitor-answer';

/**
 * The files the storefront answers at the site's root that are no page: `/robots.txt`, `/sitemap.xml`, a
 * `/.well-known/<file>`, a machine-readable file a plugin declares (`llms.txt`, a feed, a catalogue, at any depth), and
 * the two site icons. Answered as the storefront's own routes answer them, in the same order (its named routes first,
 * then the machine-file rewrite), as data (`IVisitorAnswer`), so a front that is not the storefront sends them as they
 * are. A file under the storefront's `public/` wins over all of these, and that is the front's own to check first.
 */
export class StorefrontOwnFiles {
  /** The file requests a plugin may declare, at any folder depth (the storefront's machine-file rewrite). */
  static readonly MACHINE_FILE = /^\/(?:.+\/)?[^/]+\.(?:txt|xml|json|csv|tsv|rss|atom|ics|webmanifest|yaml|yml)$/;

  private static readonly WELL_KNOWN = /^\/\.well-known\/[^/]+$/;
  private static readonly PUBLIC_ROUTE = '/fc-public-route';

  /** Whether `pathname` is one of these files; `answer` is then never null. */
  static owns(pathname: string): boolean {
    return StorefrontOwnFiles.fileOf(pathname) !== null;
  }

  /** The answer for `pathname` (read inside the visitor's `RequestScope`); null when it is none of these files. */
  static async answer(pathname: string): Promise<IVisitorAnswer | null> {
    const file = StorefrontOwnFiles.fileOf(pathname);
    if (file === null) return null;
    if (file === '/robots.txt') return VisitorAnswer.of(await RobotsFile.response(), false);
    if (file === '/favicon.ico') return StorefrontOwnFiles.icon((icon) => icon.favicon, 'favicon');
    if (file === '/apple-touch-icon.png') return StorefrontOwnFiles.icon((icon) => icon.appleTouchIcon, 'apple-touch-icon');
    const declared = StorefrontOwnFiles.declaredPath(file);
    if (declared === null) return StorefrontOwnFiles.undecodable();
    return VisitorAnswer.of(await PublicRouteProxy.getResponse(declared), false);
  }

  /**
   * A file name whose percent-encoding does not decode: the storefront's route throws reading it, and its server
   * answers that as it answers any failure of a route, a 500 kept by nobody.
   */
  private static undecodable(): IVisitorAnswer {
    return { status: 500, headers: { 'content-type': 'text/plain', 'cache-control': 'private, no-cache, no-store, max-age=0, must-revalidate' }, body: 'Internal Server Error', ownHeadersWin: true };
  }

  /**
   * The name the route table knows `pathname` by: the path without its leading slash. Only a path under the public-route
   * prefix that names no machine-readable type loses the prefix too: the storefront's machine-file rewrite is checked
   * before its route with the prefix, so `/fc-public-route/llms.txt` is asked for as `fc-public-route/llms.txt`.
   */
  private static declaredPath(pathname: string): string | null {
    const prefixed = pathname.startsWith(`${StorefrontOwnFiles.PUBLIC_ROUTE}/`) && !StorefrontOwnFiles.MACHINE_FILE.test(pathname);
    const rest = prefixed ? pathname.slice(StorefrontOwnFiles.PUBLIC_ROUTE.length) : pathname;
    try {
      return rest.split('/').filter(Boolean).map((part) => decodeURIComponent(part)).join('/').trim();
    } catch {
      return null;
    }
  }

  private static async icon(pick: Parameters<typeof SiteIconFile.named>[0], logLabel: string): Promise<IVisitorAnswer> {
    const named = await SiteIconFile.named(pick, logLabel);
    if (named) return VisitorAnswer.of(SiteIconFile.redirect(named), false);
    return {
      status: 200,
      headers: { 'content-type': SiteIconFile.PLATFORM_MARK_TYPE, 'cache-control': SiteIconFile.FILE_CACHE },
      body: '',
      publicFile: SiteIconFile.PLATFORM_MARK,
      ownHeadersWin: false,
    };
  }

  /** `pathname` when it names one of these files, else null. */
  private static fileOf(pathname: string): string | null {
    if (['/robots.txt', '/sitemap.xml', '/favicon.ico', '/apple-touch-icon.png'].includes(pathname)) return pathname;
    if (StorefrontOwnFiles.WELL_KNOWN.test(pathname)) return pathname;
    if (pathname.startsWith(`${StorefrontOwnFiles.PUBLIC_ROUTE}/`) && pathname.length > StorefrontOwnFiles.PUBLIC_ROUTE.length + 1) return pathname;
    return StorefrontOwnFiles.MACHINE_FILE.test(pathname) ? pathname : null;
  }
}
