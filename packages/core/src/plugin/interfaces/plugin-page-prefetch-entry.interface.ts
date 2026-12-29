/**
 * Records a plugin's own page needs in its FIRST response (manifest `ui.pagePrefetch`).
 *
 * A storefront component cannot fetch during a server render — it is synchronous — so a list the plugin
 * loads after mount went out as a spinner. An entry names one of the plugin's OWN routes for pages of one
 * `recipe`; the storefront fetches it before rendering and publishes the payload under
 * `<pluginSlug>:<key>` in the page prefetch, on both sides of hydration, as
 * `{ query, data }` — `query` being exactly what was asked, so the component uses the payload only when it
 * would ask the same.
 *
 * An entry applies to every page (`everyPage`: a small payload the plugin's components need wherever they render,
 * such as how it formats a value), to pages of one `recipe`, to pages whose content holds one `block`, or to the pages of the plugin's OWN `collection` — a
 * record the site resolved at an address (a product at its permalink). A record page's route may name the
 * record's own fields as `:field` segments (`products/:slug`), filled from the resolved record.
 *
 * Only anonymous-safe routes belong here: the fetch is unauthenticated and the payload lands in shared HTML.
 *
 * The one exception is an `account` entry: it applies to sections of the signed-in person's account, whose page is drawn
 * for that person alone and never kept. Its route is asked with their own session, so it must answer for whoever asks
 * (`customers/me/…`), never for an id it is given.
 */
export interface IPluginPagePrefetchEntry {
  /** The entry applies to every page the site renders. Keep its payload small: it is in every page's HTML. */
  everyPage?: boolean;
  /** The page recipe this applies to (the resolved document's `recipe`). */
  recipe?: string;
  /**
   * Or: the declaring plugin's own collection (its `shortSlug`, as the site names it when it resolves one of
   * its records at an address) whose record pages this applies to.
   */
  collection?: string;
  /** Or: a block type — the entry applies to any page whose content holds a block of this type. */
  block?: string;
  /** Or: the account sections (`accountSection.key`) that open with these records of the signed-in person.
   * `'*'` names every section: for a record the account's MENU is made from (a section's count, or whether it has
   * anything in it at all), which has to be right on whichever section the page opens. */
  account?: string[];
  /** Where the payload lands, after the plugin's slug: `<pluginSlug>:<key>`. */
  key: string;
  /** The plugin route, relative to its API base (`products`); on a record page `:field` takes that field of the record. */
  path: string;
  /** Fixed query parameters. */
  query?: Record<string, string>;
  /** Parameters taken from the page address: `{ <address parameter>: <route parameter> }`. */
  requestQuery?: Record<string, string>;
}
