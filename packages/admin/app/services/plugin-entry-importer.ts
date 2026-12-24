/**
 * Imports one plugin's admin entry, and keeps asking while the server cannot hand it over.
 *
 * A console opened or refreshed while the platform is being updated asks for the entries at the moment
 * the server that serves them is being replaced. Asked once, every plugin screen and dashboard card of
 * that page stayed missing until the reader thought to reload it. An entry the server DOES hand over and
 * that still fails is a broken build, which asking again does not mend: that one is reported at once.
 */
export class PluginEntryImporter {
  private static readonly FIRST_REST_MS = 1000;
  private static readonly LONGEST_REST_MS = 15000;
  /** Longer than an update keeps any one part of the platform away. */
  private static readonly GIVE_UP_AFTER_MS = 5 * 60 * 1000;

  constructor(
    private readonly load: (url: string) => Promise<any>,
    private readonly answers: (url: string) => Promise<boolean>,
    private readonly rest: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
  ) {}

  async import(url: string): Promise<any> {
    let waited = 0;
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.load(PluginEntryImporter.addressOf(url, attempt));
      } catch (error) {
        if (waited >= PluginEntryImporter.GIVE_UP_AFTER_MS || (attempt > 0 && await this.answers(url))) throw error;
      }
      const pause = Math.min(PluginEntryImporter.FIRST_REST_MS * 2 ** attempt, PluginEntryImporter.LONGEST_REST_MS);
      waited += pause;
      await this.rest(pause);
    }
  }

  /** A browser may remember that an address failed for as long as the page lives, so each new try has its own. */
  private static addressOf(url: string, attempt: number): string {
    return attempt === 0 ? url : `${url}${url.includes('?') ? '&' : '?'}try=${attempt}`;
  }
}
