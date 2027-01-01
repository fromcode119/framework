import { CookieConstants } from '@fromcode119/core/client';
import { IRequestContext } from './interfaces/request-context.interface';
import { RequestScope } from './request-scope';

/**
 * The visitor's own request with everything that says WHO they are taken out: the same host, scheme, language and
 * address, and none of the session, preview or visitor pass cookies. What is asked for through it is what anybody would be answered,
 * so it may be shared between visitors.
 */
export class ImpersonalVisitor {
  /** The cookies that make a request somebody's. */
  static readonly PERSONAL_COOKIES: ReadonlySet<string> = new Set<string>([...CookieConstants.AUTH_COOKIES_TO_CLEAR, CookieConstants.SITE_PREVIEW]);

  /** Whether this cookie is about the visitor at all: one of those, or the pass that decides which features they see. */
  static isAbout(cookie: string): boolean {
    return ImpersonalVisitor.PERSONAL_COOKIES.has(cookie) || cookie === CookieConstants.VISITOR_PASS;
  }

  /** `work` asked as nobody, inside this same request. Outside a request that names its reader it simply runs. */
  static run<T>(work: () => Promise<T>): Promise<T> {
    const visitor = RequestScope.context();
    return visitor ? RequestScope.runAs(ImpersonalVisitor.of(visitor), work) : work();
  }

  /** Whether this request names somebody at all: it carries a session or a preview cookie, valid or not. */
  static async isSomebody(): Promise<boolean> {
    const visitor = RequestScope.context();
    if (!visitor) return false;
    return (await Promise.all([...ImpersonalVisitor.PERSONAL_COOKIES].map((name) => visitor.cookie(name)))).some(Boolean);
  }

  static of(visitor: IRequestContext): IRequestContext {
    return {
      cookie: async (name) => (ImpersonalVisitor.isAbout(name) ? '' : visitor.cookie(name)),
      header: async (name) => (name.toLowerCase() === 'cookie' ? '' : visitor.header(name)),
      address: visitor.address ? () => visitor.address?.() ?? '' : undefined,
    };
  }
}
