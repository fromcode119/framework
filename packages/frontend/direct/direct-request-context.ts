import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * The request a server-side read belongs to. Next gives `cookies()` and `headers()` this by itself; the
 * direct server has no framework to do it, so the one request in flight is held here for the length of
 * its handling.
 */
export class DirectRequestContext {
  private static readonly store = new AsyncLocalStorage<Request>();

  static run<T>(request: Request, work: () => Promise<T>): Promise<T> {
    return DirectRequestContext.store.run(request, work);
  }

  /** Throws outside a request, as Next's `cookies()` does; callers that can run without one catch it. */
  static current(): Request {
    const request = DirectRequestContext.store.getStore();
    if (!request) throw new Error('A request scope is required to read cookies or headers here.');
    return request;
  }
}
