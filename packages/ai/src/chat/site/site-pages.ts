import { ChatApi } from '@ai/chat/chat-api';
import { IAssistantScreen } from '@ai/admin-assistant-runtime/interfaces/assistant-screen.interface';
import { IShownPage } from '@ai/chat/interfaces/shown-page.interface';

/**
 * The site's pages, made safe to stand inside the console: without a script, a form's address or a link that
 * would leave. Kept until something is saved.
 */
export class SitePages {
  /** Where a link leads, kept off `href` so pressing it never loads the site into the frame. */
  static readonly LINK = 'data-fc-href';
  private static readonly REMOVED = 'script,base,meta[http-equiv],link[rel="preload"],link[rel="modulepreload"],link[rel="prefetch"],object,embed,iframe';

  private readonly kept = new Map<string, Promise<IShownPage | null>>();

  constructor(private readonly api: ChatApi) {}

  forget(): void {
    this.kept.clear();
  }

  record(screen: IAssistantScreen): Promise<IShownPage | null> {
    return this.read({ collectionSlug: String(screen.collectionSlug), id: String(screen.id) });
  }

  at(path: string): Promise<IShownPage | null> {
    return this.read({ path });
  }

  private read(query: Record<string, string>): Promise<IShownPage | null> {
    const key = JSON.stringify(query);
    let page = this.kept.get(key);
    if (!page) {
      page = this.api.page(query).then((answer) => answer && SitePages.prepare(answer));
      page.catch(() => this.kept.delete(key));
      this.kept.set(key, page);
    }
    return page;
  }

  static prepare(page: { url: string; path: string; html: string }): IShownPage {
    const document = new DOMParser().parseFromString(page.html, 'text/html');
    document.querySelectorAll(SitePages.REMOVED).forEach((element) => element.remove());
    for (const link of document.querySelectorAll('a[href]')) {
      link.setAttribute(SitePages.LINK, link.getAttribute('href')!);
      link.setAttribute('href', 'javascript:void(0)');
      link.removeAttribute('target');
    }
    return { url: page.url, path: page.path, title: SitePages.titleOf(document), html: `<!doctype html>${document.documentElement.outerHTML}` };
  }

  /** The page's own name: a site writes its name after it for the browser's tab. */
  private static titleOf(document: Document): string {
    const site = document.querySelector('meta[property="og:site_name"]')?.getAttribute('content')?.trim();
    const title = document.title.trim();
    return (site && title.endsWith(site) ? title.slice(0, -site.length).replace(/[\s|\-–—·]+$/, '') : title) || title;
  }
}
