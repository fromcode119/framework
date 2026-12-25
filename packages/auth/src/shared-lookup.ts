import { RequestContextUtils } from '@fromcode119/core';

/**
 * One database answer for the requests that ask the same thing at the same moment.
 *
 * A page opens with a dozen requests of one person, and each of them has to know whether the session stands and
 * what the person may do here. They arrive together, so they wait for one answer instead of asking a dozen times.
 *
 * Nothing is remembered: the answer is let go the moment it arrives, so the next request asks again and a session
 * that was ended, or a role that was taken away, counts from the very next lookup. A failed lookup fails for the
 * requests that waited for it and is not kept either.
 *
 * What the database shows depends on the site a request is bound to, so the site is always part of the question.
 */
export class SharedLookup<T> {
  private readonly pending = new Map<string, Promise<T>>();

  ask(question: readonly string[], read: () => Promise<T>): Promise<T> {
    const key = JSON.stringify([String(RequestContextUtils.getTenantId() ?? ''), ...question]);
    const running = this.pending.get(key);
    if (running) return running;
    const lookup = Promise.resolve().then(read).finally(() => this.pending.delete(key));
    this.pending.set(key, lookup);
    return lookup;
  }
}
