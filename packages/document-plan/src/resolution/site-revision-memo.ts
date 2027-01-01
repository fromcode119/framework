import { KeptAnswer } from '@fromcode119/core/process';
import { FrontendConfigCache } from './frontend-config-cache';
import { ImpersonalVisitor } from '../impersonal-visitor';
import { RequestScope } from '../request-scope';
import { PayloadFingerprint } from './payload-fingerprint';
import { SharedAnswers } from './shared-answers';

/**
 * Site-wide payloads kept ACROSS requests while the site's content revision stays the same.
 *
 * The api is one process. Every storefront render asked it again for the same dictionary, the same
 * navigation menus and the same head data, and those calls queued behind each other and behind the
 * page's own resolve: about half of every render's server time was spent re-reading what had not
 * changed since the previous visitor.
 *
 * WHAT MAKES AN ENTRY STALE — the same terms as the rendered-document cache (StorefrontDocumentCache),
 * nothing time-based. The key carries the site's `contentRevision`, which the api bumps on every write
 * that can reach a page (a saved collection, a setting, a plugin's own table, a purge), and a
 * fingerprint of the whole `/system/frontend` payload, so a theme or plugin update, a visibility
 * change or a public setting starts new keys by themselves. That payload is still read on every
 * request — it is what says whether anything changed.
 *
 * WHO IS SERVED FROM IT: only a request the document route opened as anonymous, keyed by its origin (no session or preview
 * cookie; a query string does not matter, every payload here is keyed by its own arguments), because the server fetches forward the visitor's cookies and a
 * signed-in answer may be personal. Every other request runs the fetch as before, memoised per request — except for a
 * payload that is the site's own by definition (`siteWide`: its dictionary, its menus): a signed-in visitor's request asks
 * for it as nobody (`ImpersonalVisitor`) and shares it like everyone else's.
 * A failed fetch is never kept. Bounded: least recently used first out.
 */
export class SiteRevisionMemo {
  /**
   * Bounded per memoised function AND per site, then in total. One shared list of 256 let a crawl of one
   * site's product pages — or of any other site on the platform — push out every other site's dictionary,
   * menus and head data, so a page visited a minute earlier fetched them all again (80–140 ms more).
   *
   * WHO PAYS WHEN THE TOTAL IS FULL: the site holding the largest share of it, never the one that was
   * merely visited least recently. Evicting the least recently used PARTITION first let a busy site's
   * traffic push out a quiet site's entire memo, one function after another, so the quiet site's next
   * visitor fetched its menus, head data and dictionary all over again.
   */
  private static readonly MAX_PER_PARTITION = 256;
  private static readonly MAX_ENTRIES = 1024;
  /**
   * Origins are chosen by the client, so their number is bounded too. It counts ORIGINS, not partitions:
   * a partition is one memoised function at one origin, so counting them held only 128 / 5 = 25 origins
   * and a platform of ~18 sites with an alias or a second scheme each overflowed it.
   */
  private static readonly MAX_ORIGINS = 128;
  /** Partition (function + site) → its entries, both in least-recently-used-first order. */
  private static readonly partitions = new Map<string, Map<string, KeptAnswer<unknown>>>();
  /**
   * The weight of what is kept, not just its count: 256 dictionaries of one site at ~1 MB each are the
   * whole heap of the storefront's main process (~259 MB in its 512 MB container). Measured as the JSON
   * length of each answer once it is in; the oldest go first when the total passes the budget.
   */
  private static readonly MAX_BYTES = 12 * 1024 * 1024;
  private static readonly weights = new WeakMap<KeptAnswer<unknown>, number>();
  /** The site-wide answers (dictionaries, menus), one copy for all the addresses that were given the same one. */
  private static readonly shared = new SharedAnswers();
  private static bytes = 0;
  private static size = 0;
  private static nextFunctionId = 0;
  /** Entries pushed out by a bound (not those retired by a new revision), since this process started. */
  private static evicted = 0;
  /**
   * The revision each origin was last served at. An answer keyed by an older revision can never be read
   * again, yet it stayed resident until the count bound pushed it out: a site that writes often (and one
   * whose dictionary alone is ~1 MB of JSON) filled the process with superseded copies, the storefront's
   * main process sat at its heap ceiling and died with out-of-memory. A new revision drops them at once.
   */
  private static readonly revisions = new Map<string, string>();

  /**
   * `keep` decides, once the answer is in, whether it may serve later requests; an answer it refuses
   * is dropped, so the next request asks again (a 404 lookup must reach the api every time to be logged).
   */
  static memo<A extends (string | number | boolean)[], R>(
    fn: (...args: A) => Promise<R>,
    keep: (value: R) => boolean = () => true,
    /** Names this memo in the response's Server-Timing (`memo-hit-<label>` …); a fixed word, never a value. */
    label = '',
    siteWide = false,
  ): (...args: A) => Promise<R> {
    const id = `f${++SiteRevisionMemo.nextFunctionId}`;
    const perRequest = RequestScope.memo(siteWide ? (...args: A): Promise<R> => ImpersonalVisitor.run(() => fn(...args)) : fn);
    // Nothing to share with (a preview of a site nobody else may read): asked as the visitor, who may read it.
    const own = siteWide ? RequestScope.memo(fn) : perRequest;
    const note = (outcome: string): void => { if (label) RequestScope.note(`memo-${outcome}-${label}`); };
    return async (...args: A): Promise<R> => {
      const shareKey = siteWide ? RequestScope.siteKey() : RequestScope.shareKey();
      if (!shareKey) { note('private'); return own(...args); }
      const revision = await SiteRevisionMemo.revisionKey();
      if (!revision) { note('private'); return own(...args); }
      SiteRevisionMemo.retireSuperseded(shareKey, revision);
      const key = [revision, ...args.map((arg) => `${typeof arg}:${String(arg)}`)].join('\u0000');
      const partitionKey = `${id}\u0000${shareKey}`;
      const partition = SiteRevisionMemo.touch(partitionKey);
      const kept = partition.get(key) as KeptAnswer<R> | undefined;
      if (kept) {
        partition.delete(key);
        partition.set(key, kept);
        note('hit');
        return kept.read();
      }
      note('miss');
      const pending = perRequest(...args);
      const entry = new KeptAnswer<R>(pending);
      partition.set(key, entry);
      SiteRevisionMemo.size++;
      const drop = () => {
        if (partition.get(key) !== entry) return;
        SiteRevisionMemo.unweigh(entry);
        partition.delete(key);
        SiteRevisionMemo.size--;
        if (!partition.size && SiteRevisionMemo.partitions.get(partitionKey) === partition) SiteRevisionMemo.partitions.delete(partitionKey);
      };
      pending.then((value) => {
        if (!keep(value)) return drop();
        if (partition.get(key) === entry) SiteRevisionMemo.weigh(entry, value, siteWide);
      }, drop);
      SiteRevisionMemo.evict(partition);
      return pending;
    };
  }

  /** Forgets everything this origin kept at another revision, once it is served at a new one. */
  private static retireSuperseded(shareKey: string, revision: string): void {
    const previous = SiteRevisionMemo.revisions.get(shareKey);
    SiteRevisionMemo.revisions.delete(shareKey);
    SiteRevisionMemo.revisions.set(shareKey, revision);
    while (SiteRevisionMemo.revisions.size > SiteRevisionMemo.MAX_ORIGINS) {
      SiteRevisionMemo.revisions.delete(SiteRevisionMemo.revisions.keys().next().value as string);
    }
    if (previous === undefined || previous === revision) return;
    for (const [partitionKey, partition] of SiteRevisionMemo.partitions) {
      if (partitionKey.slice(partitionKey.indexOf('\u0000') + 1) !== shareKey) continue;
      SiteRevisionMemo.discard(partitionKey, partition);
    }
  }

  /** Counts an answer's weight once it is in, then trims to the budget. */
  private static weigh<R>(entry: KeptAnswer<R>, value: R, siteWide: boolean): void {
    let json = '';
    try { json = JSON.stringify(value) ?? ''; } catch { json = ''; }
    const weight = json.length;
    if (siteWide && json) entry.settle(SiteRevisionMemo.shared.hold(entry, json, value));
    SiteRevisionMemo.weights.set(entry, weight);
    SiteRevisionMemo.bytes += weight;
    SiteRevisionMemo.trimToBudget();
  }

  private static unweigh(entry: KeptAnswer<unknown> | undefined): void {
    const weight = entry ? SiteRevisionMemo.weights.get(entry) : undefined;
    if (!entry || weight === undefined) return;
    SiteRevisionMemo.weights.delete(entry);
    SiteRevisionMemo.shared.release(entry);
    SiteRevisionMemo.bytes -= weight;
  }

  /** A whole partition out: its count and its weight. Emptied too, so an entry of it still in flight finds nothing to drop. */
  private static discard(partitionKey: string, partition: Map<string, KeptAnswer<unknown>>): void {
    SiteRevisionMemo.size -= partition.size;
    for (const entry of partition.values()) SiteRevisionMemo.unweigh(entry);
    partition.clear();
    SiteRevisionMemo.partitions.delete(partitionKey);
  }

  /** The partition, moved to most recently used. */
  private static touch(partitionKey: string): Map<string, KeptAnswer<unknown>> {
    const partition = SiteRevisionMemo.partitions.get(partitionKey) ?? new Map<string, KeptAnswer<unknown>>();
    SiteRevisionMemo.partitions.delete(partitionKey);
    SiteRevisionMemo.partitions.set(partitionKey, partition);
    return partition;
  }

  /** Inside the partition past its own bound, then past the origin bound, then past the total. */
  private static evict(partition: Map<string, KeptAnswer<unknown>>): void {
    while (partition.size > SiteRevisionMemo.MAX_PER_PARTITION) SiteRevisionMemo.dropOldest(partition);
    SiteRevisionMemo.trimOrigins();
    SiteRevisionMemo.trimToBudget();
  }

  /** The origin a partition key belongs to. */
  private static originOf(partitionKey: string): string {
    return partitionKey.slice(partitionKey.indexOf('\u0000') + 1);
  }

  /** Past the origin bound, the least recently used ORIGIN goes, with all of its partitions. */
  private static trimOrigins(): void {
    // A partition is at most one per function and origin, so fewer partitions than origins cannot overflow.
    if (SiteRevisionMemo.partitions.size <= SiteRevisionMemo.MAX_ORIGINS) return;
    const order: string[] = [];
    for (const partitionKey of SiteRevisionMemo.partitions.keys()) {
      const origin = SiteRevisionMemo.originOf(partitionKey);
      if (!order.includes(origin)) order.push(origin);
    }
    while (order.length > SiteRevisionMemo.MAX_ORIGINS) {
      const origin = order.shift() as string;
      for (const [partitionKey, partition] of [...SiteRevisionMemo.partitions]) {
        if (SiteRevisionMemo.originOf(partitionKey) !== origin) continue;
        SiteRevisionMemo.evicted += partition.size;
        SiteRevisionMemo.discard(partitionKey, partition);
      }
    }
  }

  /**
   * Past the total count or weight, the site holding the largest share of it gives up its oldest entry —
   * from its own least recently used partition — until the total fits. A site that is small stays whole
   * however quiet it is, so a crawl of one site (or a language list of another) can only push out itself.
   */
  private static trimToBudget(): void {
    while (SiteRevisionMemo.size > SiteRevisionMemo.MAX_ENTRIES || SiteRevisionMemo.bytes > SiteRevisionMemo.MAX_BYTES) {
      const shares = new Map<string, { entries: number; bytes: number; oldest: string }>();
      for (const [partitionKey, partition] of SiteRevisionMemo.partitions) {
        const origin = SiteRevisionMemo.originOf(partitionKey);
        const share = shares.get(origin) ?? { entries: 0, bytes: 0, oldest: partitionKey };
        share.entries += partition.size;
        for (const entry of partition.values()) share.bytes += SiteRevisionMemo.weights.get(entry) ?? 0;
        shares.set(origin, share);
      }
      let victim: string | undefined;
      let largest = -1;
      for (const share of shares.values()) {
        const weight = Math.max(share.entries / SiteRevisionMemo.MAX_ENTRIES, share.bytes / SiteRevisionMemo.MAX_BYTES);
        if (weight > largest) { largest = weight; victim = share.oldest; }
      }
      const partition = victim === undefined ? undefined : SiteRevisionMemo.partitions.get(victim);
      if (!partition || !victim) return;
      SiteRevisionMemo.dropOldest(partition);
      if (!partition.size && SiteRevisionMemo.partitions.get(victim) === partition) SiteRevisionMemo.partitions.delete(victim);
    }
  }

  private static dropOldest(partition: Map<string, KeptAnswer<unknown>>): void {
    const oldest = partition.keys().next().value as string;
    SiteRevisionMemo.unweigh(partition.get(oldest));
    partition.delete(oldest);
    SiteRevisionMemo.size--;
    SiteRevisionMemo.evicted++;
  }

  /** `contentRevision` + a fingerprint of this request's `/system/frontend` payload; '' when it carries none. */
  static async revisionKey(): Promise<string> {
    const config = await FrontendConfigCache.read();
    const revision = String(config?.contentRevision ?? '');
    if (!config || !revision) return '';
    return `${revision}|${PayloadFingerprint.ofSite(config)}`;
  }

  /**
   * What this request's memo reads were (`memo-hit-prefetch`, `memo-miss-translations`, `memo-private-resolve`
   * …) and how many entries this process has pushed out by a bound (`memo-evicted`, the count in `desc`),
   * as `Server-Timing` entries. Fixed words and a count: nothing of the visitor, the path or the content.
   */
  static timingEntries(): string[] {
    return [...RequestScope.notes(), `memo-evicted;desc="${SiteRevisionMemo.evicted}"`];
  }

  /** Test seam. */
  static reset(): void {
    SiteRevisionMemo.evicted = 0;
    SiteRevisionMemo.partitions.clear();
    SiteRevisionMemo.shared.clear();
    SiteRevisionMemo.revisions.clear();
    SiteRevisionMemo.size = 0;
    SiteRevisionMemo.bytes = 0;
  }
}
