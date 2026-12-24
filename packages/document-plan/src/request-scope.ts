import { AsyncLocalStorage } from 'node:async_hooks';
import { IRequestContext } from './interfaces/request-context.interface';

/**
 * One storefront request's memo, so a payload every step of a render asks for is fetched once.
 *
 * React `cache()` only memoises inside a React SERVER COMPONENT render. The storefront document is
 * served by a route handler (`fc-document`), where `cache()` is a plain pass-through — measured: three
 * calls ran the fetch three times. So every reader of `/system/frontend`, `/system/i18n` and
 * `/system/resolve` made its own round trip to the api, one after another, and every page paid for
 * all of them: about a second, on every path, 404s included.
 *
 * `run` opens the scope for one request (and may bind the request reader the server api calls use); `memo` dedupes by argument inside it (primitives by value,
 * objects by identity — the same rule as `cache()`). Outside a scope it uses the memo the host configured
 * (`configureOutsideScope`: a server component render keeps the memo its framework already had) and calls
 * the function itself otherwise. Nothing outlives the request.
 */
export class RequestScope {
  private static readonly storage = new AsyncLocalStorage<Map<unknown, Map<string, unknown>>>();
  private static readonly objectIds = new WeakMap<object, number>();
  private static nextObjectId = 0;

  private static readonly ANONYMOUS = Symbol('anonymous');

  /**
   * `shareKey` is set only for a request that carries nothing making its payloads personal (no session
   * or preview cookie, no query beyond the locale) — the document cache's own test — and names what
   * those payloads still depend on (the origin they were requested at). Only such a request may read
   * the site-wide payloads kept across requests (`SiteRevisionMemo`).
   *
   * `siteKey` names the same origin for a request that DOES carry a session: such a request may share only the
   * payloads asked for as nobody (`ImpersonalVisitor`), never one read with its own cookies.
   */
  static run<T>(work: () => Promise<T>, options: { shareKey?: string; siteKey?: string; context?: IRequestContext } = {}): Promise<T> {
    const store = new Map<unknown, Map<string, unknown>>();
    if (options.context) store.set(RequestScope.CONTEXT, new Map([['context', options.context]]));
    if (options.shareKey) store.set(RequestScope.ANONYMOUS, new Map([['key', options.shareKey]]));
    if (options.siteKey) store.set(RequestScope.SITE, new Map([['key', options.siteKey]]));
    return RequestScope.storage.run(store, work);
  }

  /** `work` in this same request, its memos included, with `context` as the visitor the server api calls read. */
  static runAs<T>(context: IRequestContext, work: () => Promise<T>): Promise<T> {
    const store = new Map(RequestScope.storage.getStore() ?? []);
    store.set(RequestScope.CONTEXT, new Map([['context', context]]));
    return RequestScope.storage.run(store, work);
  }

  private static readonly SITE = Symbol('site');

  private static readonly NOTES = Symbol('notes');
  private static readonly CONTEXT = Symbol('context');

  /** The request reader this scope was opened with; undefined when it was opened without one or there is no scope. */
  static context(): IRequestContext | undefined {
    return RequestScope.storage.getStore()?.get(RequestScope.CONTEXT)?.get('context') as IRequestContext | undefined;
  }

  /** Records a fixed word about this request (a memo hit, say); repeated words count once. Nothing outside a scope. */
  static note(name: string): void {
    const store = RequestScope.storage.getStore();
    if (!store) return;
    const notes = (store.get(RequestScope.NOTES) ?? new Map([['names', new Set<string>()]])) as Map<string, Set<string>>;
    notes.get('names')?.add(name);
    store.set(RequestScope.NOTES, notes as unknown as Map<string, unknown>);
  }

  /** The words recorded so far in this request, in the order they came. */
  static notes(): string[] {
    const notes = RequestScope.storage.getStore()?.get(RequestScope.NOTES) as unknown as Map<string, Set<string>> | undefined;
    return [...(notes?.get('names') ?? [])];
  }

  /** The anonymous request's share key; '' for a personal request or outside a scope. */
  static shareKey(): string {
    return String(RequestScope.storage.getStore()?.get(RequestScope.ANONYMOUS)?.get('key') ?? '');
  }

  /** The origin whose site-wide payloads this request may share when it asks for them as nobody; '' when it may not. */
  static siteKey(): string {
    return RequestScope.shareKey() || String(RequestScope.storage.getStore()?.get(RequestScope.SITE)?.get('key') ?? '');
  }

  private static outsideScopeMemo: (<A extends unknown[], R>(fn: (...args: A) => R) => (...args: A) => R) | null = null;

  /**
   * The memo a host's own renders keep outside a scope (a server component render has its framework's
   * per-render memo). Set once by the host; until then, and in a host without one, outside a scope the
   * function simply runs.
   */
  static configureOutsideScope(memo: <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A) => R): void {
    RequestScope.outsideScopeMemo = memo;
  }

  static memo<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
    let outsideScope: ((...args: A) => R) | null = null;
    return (...args: A): R => {
      const store = RequestScope.storage.getStore();
      if (!store) {
        outsideScope ??= RequestScope.outsideScopeMemo ? RequestScope.outsideScopeMemo(fn) : null;
        return (outsideScope ?? fn)(...args);
      }
      let entries = store.get(fn);
      if (!entries) {
        entries = new Map();
        store.set(fn, entries);
      }
      const key = args.map((arg) => RequestScope.keyOf(arg)).join('\u0000');
      if (!entries.has(key)) entries.set(key, fn(...args));
      return entries.get(key) as R;
    };
  }

  private static keyOf(value: unknown): string {
    if (value !== null && (typeof value === 'object' || typeof value === 'function')) {
      let id = RequestScope.objectIds.get(value);
      if (id === undefined) {
        id = ++RequestScope.nextObjectId;
        RequestScope.objectIds.set(value, id);
      }
      return `o${id}`;
    }
    return `${typeof value}:${String(value)}`;
  }
}
