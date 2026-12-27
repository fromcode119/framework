import { createHash } from 'node:crypto';

/**
 * One copy of an answer that several addresses were each given.
 *
 * A site is asked for at every address it answers on (with and without `www`, over both schemes, its aliases),
 * and two sites running the same plugins have the same dictionary. Each address keeps its own entry, since each
 * is retired and bounded on its own, but equal answers are held once. For answers nobody alters after they are in.
 */
export class SharedAnswers {
  private readonly answers = new Map<string, { answer: unknown; holders: number }>();
  private readonly prints = new WeakMap<object, string>();

  /** The copy `holder` is to keep: the one already held with this very `json`, else `answer` itself. */
  hold<T>(holder: object, json: string, answer: T): T {
    this.release(holder);
    const print = createHash('sha1').update(json).digest('base64url');
    const held = this.answers.get(print) ?? { answer, holders: 0 };
    held.holders += 1;
    this.answers.set(print, held);
    this.prints.set(holder, print);
    return held.answer as T;
  }

  /** `holder` keeps it no longer; the last one to let go lets the copy go. */
  release(holder: object): void {
    const print = this.prints.get(holder);
    const held = print === undefined ? undefined : this.answers.get(print);
    if (print === undefined || !held) return;
    this.prints.delete(holder);
    held.holders -= 1;
    if (held.holders <= 0) this.answers.delete(print);
  }

  clear(): void {
    this.answers.clear();
  }

  get size(): number {
    return this.answers.size;
  }
}
