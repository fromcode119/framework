/**
 * Which site the console opens on for an account that administers one or more.
 *
 * The console always stands in a site: the platform's own pages open over it. In order:
 *  1. the site whose address the console was opened at, when the account administers it;
 *  2. the site the person worked in last;
 *  3. the first one.
 *
 * A workspace opens as its own console, which has no way to the other sites by design, so it is entered
 * by itself only when its address asked for it or when there is nothing else to enter.
 */
export class ConsoleSiteChoice {
  /** How many visited sites are remembered: enough for the "recently opened" group of the site list. */
  private static readonly REMEMBERED = 5;

  /** Where an account's visited sites are kept, newest first. */
  static key(userId: string | number): string {
    return `user:${userId}:console_sites`;
  }

  static visited(stored: string | null): string[] {
    try {
      const ids: unknown = JSON.parse(stored || '[]');
      return Array.isArray(ids) ? ids.map((id) => String(id ?? '').trim()).filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  /** The visited list with `siteId` on top. */
  static visit(visited: readonly string[], siteId: string): string[] {
    return [siteId, ...visited.filter((id) => id !== siteId)].slice(0, ConsoleSiteChoice.REMEMBERED);
  }

  static choose(input: {
    sites: ReadonlyArray<{ id: string; isWorkspace: boolean }>;
    addressSiteId?: string | null;
    visited: readonly string[];
  }): string | undefined {
    if (input.addressSiteId && input.sites.some((site) => site.id === input.addressSiteId)) return input.addressSiteId;
    const ordinary = input.sites.filter((site) => !site.isWorkspace);
    const offered = (ordinary.length ? ordinary : input.sites).map((site) => site.id);
    return input.visited.find((id) => offered.includes(id)) ?? offered[0];
  }
}
