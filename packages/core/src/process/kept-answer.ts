/**
 * An answer kept across requests, without the request that asked for it first.
 *
 * A promise remembers the async context it was made in for as long as the promise itself lives. A cache that
 * kept the promise therefore kept the first asker's whole request beside every answer: its scope, and through
 * it each payload that request had read, about a megabyte of dictionary behind one page's head data. No bound
 * saw it, because the bounds weigh the answer. Once the answer is in, only the answer is held here; until then
 * the promise is, so that everyone who asks meanwhile shares the one piece of work.
 */
export class KeptAnswer<T> {
  private pending: Promise<T> | null;
  private answer: T | undefined;

  constructor(work: Promise<T>) {
    this.pending = work;
    // A failure stays with the promise: whoever reads it is told, and the cache drops the entry.
    work.then((answer) => this.settle(answer), () => undefined);
  }

  /** The answer, or the work still under way. The promise returned belongs to whoever asked. */
  read(): Promise<T> {
    return this.pending ?? Promise.resolve(this.answer as T);
  }

  /** Holds `answer` from now on: the answer itself, or an equal one already held elsewhere. */
  settle(answer: T): void {
    this.answer = answer;
    this.pending = null;
  }
}
