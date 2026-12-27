import { AsyncLocalStorage } from 'node:async_hooks';
import v8 from 'node:v8';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { KeptAnswer } from '@core/process/kept-answer';

/** What a cache holds on to across requests: the answer, and nothing of the request that asked for it first. */
describe('KeptAnswer', () => {
  const collect = async (): Promise<void> => {
    v8.setFlagsFromString('--expose_gc');
    const gc = vm.runInNewContext('gc') as () => void;
    for (let i = 0; i < 5; i++) { await new Promise((resolve) => setTimeout(resolve, 5)); gc(); }
  };

  const keepFrom = async (keep: (work: Promise<string>) => unknown): Promise<{ held: unknown; request: WeakRef<object> }> => {
    const storage = new AsyncLocalStorage<object>();
    let request = { dictionary: new Array(1000).fill('word') } as object | null;
    const seen = new WeakRef(request as object);
    const held = await storage.run(request as object, async () => {
      const work = (async () => { await new Promise((resolve) => setTimeout(resolve, 1)); return 'answer'; })();
      const kept = keep(work);
      await work;
      return { kept };
    });
    request = null;
    return { held, request: seen };
  };

  // Node 22 ties a promise to its async context for life, and a cache of plain promises fails this there.
  it('lets the request go once the answer is in', async () => {
    const kept = await keepFrom((work) => new KeptAnswer(work));
    await collect();
    expect(kept.request.deref()).toBeUndefined();
    expect(await (kept.held as { kept: KeptAnswer<string> }).kept.read()).toBe('answer');
  });

  it('gives everyone who asks meanwhile the same work, and a failure to each of them', async () => {
    let fail: (error: Error) => void = () => undefined;
    const kept = new KeptAnswer(new Promise<string>((_, reject) => { fail = reject; }));
    const readers = [kept.read(), kept.read()];
    fail(new Error('down'));
    for (const outcome of await Promise.allSettled(readers)) expect(outcome).toMatchObject({ status: 'rejected', reason: { message: 'down' } });
  });
});
