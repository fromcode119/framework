import { ITranslationContextValue } from '@react/context/interfaces/translation-context-value.interface';

/**
 * Capabilities handed to a stat contributor's `loadStats` by the overview panel: the cross-plugin
 * namespace facade (so a plugin resolves ITS OWN client), the API client surface, and the active
 * translation function. Contributors never receive framework internals beyond these.
 */
export interface IAccountOverviewStatContext {
  namespace: (namespace: string) => any;
  api: any;
  t: ITranslationContextValue['t'];
  /**
   * A record that came inside the page (`<plugin>:<key>`, manifest `ui.pagePrefetch` with `account`), or null. A contributor's
   * optional `readStats(context)` / `readSummaries(context)` answer from it without waiting, null when it is not there.
   */
  record: <T = any>(key: string) => T | null; // eslint-disable-line @typescript-eslint/no-explicit-any
}
