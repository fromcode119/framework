/**
 * The texts of an extension that runs but has not handed its texts to the server yet.
 *
 * After an update the api answers before every extension has started, and the texts it sends then lack
 * those of the ones still starting. The answer is a good one, so it was never asked for again, and their
 * screens printed keys (`<extension>.widgets.title`) until the reader reloaded the page. Here a text of an
 * active extension the answer holds nothing for is asked for again, and is left blank until it comes.
 */
export class LateExtensionTexts {
  private static readonly FIRST_MS = 1000;
  private static readonly LONGEST_MS = 30_000;
  /** About four minutes. An extension that still has no texts has none, and its keys are shown. */
  private static readonly MAX_ASKS = 12;

  private asks = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private load: () => void = () => undefined;
  private slugs: ReadonlySet<string> = new Set();

  /** What this render knows: how the texts are loaded, and the extensions that are active. */
  follow(load: () => void, slugs: string[]): void {
    this.load = load;
    this.slugs = new Set(slugs);
  }

  /** Whether the text is still to come: the server sent nothing of its extension. Asking arranges for the texts to be loaded again. */
  isAwaited(sent: Record<string, any>, key: string): boolean {
    const slug = String(key || '').split('.')[0];
    if (!this.slugs.has(slug) || slug in sent || this.asks >= LateExtensionTexts.MAX_ASKS) return false;
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      this.asks += 1;
      this.load();
    }, Math.min(LateExtensionTexts.FIRST_MS * 2 ** this.asks, LateExtensionTexts.LONGEST_MS));
    return true;
  }

  /** The extensions changed: the count starts over. */
  restart(): void {
    this.stop();
    this.asks = 0;
  }

  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
