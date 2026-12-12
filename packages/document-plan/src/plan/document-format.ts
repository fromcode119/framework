import { IHeadData } from '../interfaces/head-data.interface';
import { ForwardedVisitor } from './forwarded-visitor';
import { ResolvedContentMetadata } from './resolved-content-metadata';

/**
 * Whether a request gets the document as Markdown instead of HTML: only when the site's head-data provider says the
 * site offers it (`IHeadData.markdownAlternate`), and then for a client that asks for `text/markdown` before
 * `text/html`, or whose `User-Agent` names one of the agents the provider lists (`IHeadData.markdownUserAgents`).
 * Every other request — a browser, a search engine — gets the page. Decided here, where the site's settings are; the
 * front only converts.
 */
export class DocumentFormat {
  /** Read inside the request's scope: the site head data is the one `buildSiteMetadata` fetches, memoised per site. */
  static async markdown(visitor: ForwardedVisitor): Promise<boolean> {
    return DocumentFormat.decide(await ResolvedContentMetadata.fetchSite(), visitor.header('accept'), visitor.header('user-agent'));
  }

  static decide(head: IHeadData | null, accept: string, userAgent: string): boolean {
    if (head?.markdownAlternate !== true) return false;
    return DocumentFormat.asksForMarkdown(accept) || DocumentFormat.listedAgent(userAgent, head.markdownUserAgents ?? []);
  }

  /** `text/markdown` named with a weight above zero and at least that of `text/html` (or of `text/*` and `*\/*` when HTML is not named). */
  static asksForMarkdown(accept: string): boolean {
    const markdown = DocumentFormat.weight(accept, 'text/markdown');
    if (markdown <= 0) return false;
    const html = DocumentFormat.weight(accept, 'text/html');
    return markdown >= (html >= 0 ? html : Math.max(DocumentFormat.weight(accept, 'text/*'), DocumentFormat.weight(accept, '*/*')));
  }

  /** A listed token as a word of the `User-Agent` (`ClaudeBot` in `…compatible; ClaudeBot/1.0; …`), case ignored. */
  static listedAgent(userAgent: string, tokens: readonly string[]): boolean {
    const agent = String(userAgent || '').toLowerCase();
    return tokens.some((token) => {
      const word = String(token || '').trim().toLowerCase();
      if (!word) return false;
      let at = agent.indexOf(word);
      while (at >= 0) {
        const before = agent[at - 1] ?? '';
        const after = agent[at + word.length] ?? '';
        if (!/[a-z0-9-]/.test(before) && !/[a-z0-9-]/.test(after)) return true;
        at = agent.indexOf(word, at + 1);
      }
      return false;
    });
  }

  /** The weight (`q`) a media range is given, -1 when it is not named. */
  private static weight(accept: string, range: string): number {
    for (const part of String(accept || '').split(',')) {
      const [type, ...params] = part.split(';').map((field) => field.trim());
      if (type.toLowerCase() !== range) continue;
      const q = params.find((param) => param.toLowerCase().startsWith('q='));
      const value = q ? Number.parseFloat(q.slice(2)) : 1;
      return Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 1;
    }
    return -1;
  }
}
