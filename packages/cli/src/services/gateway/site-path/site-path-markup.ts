import { SitePathConstants } from '@fromcode119/core';
import { IShownSite } from '@cli/services/gateway/site-path/interfaces/shown-site.interface';

/** Puts a site's path back in front of the addresses a page, a header or a manifest of that site names. */
export class SitePathMarkup {
  private static readonly ATTRIBUTES = /(\s(?:href|src|action|formaction|poster)=)(["'])(\/(?!\/)[^"']*)\2/gi;
  private static readonly SETS = /(\s(?:srcset|imagesrcset)=)(["'])([^"']*)\2/gi;
  private static readonly STYLES = /(url\((?:["']|&quot;|&#x27;)?)(\/(?!\/)[^)"'&]*)/gi;
  private static readonly MANIFEST = /("(?:start_url|scope|src|id|url|action)"\s*:\s*")(\/(?!\/)[^"]*)/g;

  /** A browser keeps a cookie so named only with `Path=/`, so it is told apart by its name and not by the path. */
  private static readonly HOST_ONLY = '__Host-';

  static html(html: string, site: IShownSite): string {
    return SitePathMarkup.absolute(html, site)
      .replace(SitePathMarkup.ATTRIBUTES, (_all, name: string, quote: string, url: string) => `${name}${quote}${SitePathMarkup.outer(url, site)}${quote}`)
      .replace(SitePathMarkup.SETS, (_all, name: string, quote: string, set: string) => `${name}${quote}${SitePathMarkup.set(set, site)}${quote}`)
      .replace(SitePathMarkup.STYLES, (_all, open: string, url: string) => `${open}${SitePathMarkup.outer(url, site)}`)
      .replace(/<html\b/i, `<html ${SitePathConstants.ATTRIBUTE}="${site.address.path}"`);
  }

  static manifest(json: string, site: IShownSite): string {
    return SitePathMarkup.absolute(json, site).replace(SitePathMarkup.MANIFEST, (_all, open: string, url: string) => `${open}${SitePathMarkup.outer(url, site)}`);
  }

  /** A `Link` header: `</styles.css>; rel=preload`. */
  static link(header: string, site: IShownSite): string {
    return header.replace(/<(\/(?!\/)[^>]*)>/g, (_all, url: string) => `<${SitePathMarkup.outer(url, site)}>`);
  }

  /** A redirect the site sends: relative to its root, or absolute on its own host. */
  static location(location: string, site: IShownSite): string {
    return location.startsWith('/') ? SitePathMarkup.outer(location, site) : SitePathMarkup.absolute(location, site);
  }

  /** The site's cookies stay the site's: neither the host's own site nor its neighbours read them. */
  static cookie(cookie: string, site: IShownSite): string {
    if (cookie.startsWith(SitePathMarkup.HOST_ONLY)) return cookie.replace('=', `${SitePathMarkup.mark(site)}=`);
    return cookie.replace(/;\s*domain=[^;]*/i, '').replace(/;\s*path=(\/[^;]*)/i, (_all, path: string) => `; Path=${site.address.outer(path.trim())}`);
  }

  /** The name the site itself gave a cookie the browser sends, or null for one that is another site's of this host. */
  static ownName(name: string, site: IShownSite): string | null {
    if (!name.startsWith(SitePathMarkup.HOST_ONLY)) return name;
    const mark = SitePathMarkup.mark(site);
    return name.endsWith(mark) ? name.slice(0, -mark.length) : null;
  }

  /** `/de/shop` as the end of a cookie's name. */
  private static mark(site: IShownSite): string {
    return site.address.path.replace(/\//g, '~');
  }

  private static outer(url: string, site: IShownSite): string {
    return SitePathConstants.SHARED_ROOTS.some((root) => url.startsWith(root)) ? url : site.address.outer(url);
  }

  private static set(value: string, site: IShownSite): string {
    return value.split(/,\s+/).map((entry) => SitePathMarkup.outer(entry.trim(), site)).join(', ');
  }

  /** `https://de.example.com/prices` → `https://example.com/de/prices`; the front page is `/de`, as its links name it. */
  private static absolute(text: string, site: IShownSite): string {
    const host = site.siteHost.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return text.replace(new RegExp(`(https?:\\/\\/)${host}(?![\\w.:-])(?:\\/(?=["'\\s<>?#&]|$))?`, 'gi'), `$1${site.publicHost}${site.address.path}`);
  }
}
