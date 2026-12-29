/**
 * Translations waiting for the one running, with the size of each program. They run one at a time, the largest
 * first: the largest program needs the most memory, and the most is free before the others are resident.
 */
export class ProgramTranslationQueue {
  private static readonly waiting: Array<{ size: number; start: () => void }> = [];
  private static busy = false;
  /**
   * How long measuring what the plugins provide may hold the queue. One that takes longer goes on beside it and waits
   * for a second turn to be translated, so a theme that hangs does not hold the programs of other sites.
   */
  private static readonly MEASURING_TURN_MS = 5_000;

  /** Runs `measure`, then `translate` with its answer, when their turn comes. */
  static run<M, T>(size: number, measure: () => Promise<M>, translate: (measured: M) => Promise<T>): Promise<T> {
    return ProgramTranslationQueue.enqueue(size, async (): Promise<() => Promise<T>> => {
      const measuring = measure();
      if (await ProgramTranslationQueue.withinTurn(measuring)) {
        const translated = await translate(await measuring);
        return () => Promise.resolve(translated);
      }
      return async () => {
        const measured = await measuring;
        return ProgramTranslationQueue.enqueue(size, () => translate(measured));
      };
    }).then((rest) => rest());
  }

  /** Whether `measuring` ends within its turn. It runs the theme's code, which may hang. */
  private static withinTurn(measuring: Promise<unknown>): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const over = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), ProgramTranslationQueue.MEASURING_TURN_MS);
    });
    return Promise.race([measuring.then(() => true), over]).finally(() => clearTimeout(timer));
  }

  private static enqueue<T>(size: number, task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      ProgramTranslationQueue.waiting.push({
        size,
        start: () => {
          void task().then(resolve, reject).finally(() => {
            ProgramTranslationQueue.busy = false;
            ProgramTranslationQueue.startNext();
          });
        },
      });
      ProgramTranslationQueue.startNext();
    });
  }

  private static startNext(): void {
    if (ProgramTranslationQueue.busy || !ProgramTranslationQueue.waiting.length) return;
    let largest = 0;
    ProgramTranslationQueue.waiting.forEach((entry, index) => {
      if (entry.size > ProgramTranslationQueue.waiting[largest].size) largest = index;
    });
    const [next] = ProgramTranslationQueue.waiting.splice(largest, 1);
    ProgramTranslationQueue.busy = true;
    next.start();
  }
}
