import { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import { IProgramNativeChecks } from '@/lib/ssr/program/interfaces/program-native-checks.interface';
import { IProgramNativeReportStore } from '@/lib/ssr/program/interfaces/program-native-report-store.interface';
import { IProgramNativeSiteRecord } from '@/lib/ssr/program/interfaces/program-native-site-record.interface';

/**
 * What the native renderer did for each site, kept in this process's memory and nowhere else: which renderer
 * the site asked for, how many of its pages the native renderer drew, and how they compared with Node's.
 * The console reads it through the frontend's internal status route, so it covers the time since this
 * process started, which the route states with it.
 *
 * Module state, like the program pool's: the document route that draws the pages and the internal route that
 * reads this are both route handlers of the one server build, so they share this module.
 */
export class ProgramNativeReport {
  private static readonly kept: IProgramNativeReportStore = { sites: new Map(), failures: new Map() };

  /** A page of `siteId` is being drawn, with this renderer setting and this generation. */
  static page(siteId: string, mode: string, available: boolean, generation: ThemeSsrGeneration): void {
    const sites = ProgramNativeReport.store().sites;
    const known = sites.get(siteId);
    const now = Date.now();
    // A new generation (another theme or plugin version) is another program: its counts start again.
    const record = known && known.generation.token === generation.token ? known : ProgramNativeReport.fresh(generation, now);
    record.mode = mode;
    record.available = available;
    record.lastPageAt = now;
    sites.set(siteId, record);
  }

  /** In native mode: whether the native renderer drew the page, or Node did instead. */
  static served(siteId: string, natively: boolean): void {
    const record = ProgramNativeReport.store().sites.get(siteId);
    if (!record) return;
    if (natively) record.served.native += 1;
    else record.served.node += 1;
  }

  /** In compare mode: how the native page compared with Node's; `where` says where a different one differed. */
  static checked(siteId: string, outcome: keyof IProgramNativeChecks, path: string, where = ''): void {
    const record = ProgramNativeReport.store().sites.get(siteId);
    if (!record) return;
    record.checks[outcome] += 1;
    if (outcome === 'different') record.lastDifferent = { path, where, at: new Date().toISOString() };
  }

  static translationFailed(token: string, reason: string): void {
    ProgramNativeReport.store().failures.set(token, reason);
  }

  static translationFailure(token: string): string | null {
    return ProgramNativeReport.store().failures.get(token) ?? null;
  }

  static recordOf(siteId: string): Readonly<IProgramNativeSiteRecord> | null {
    return ProgramNativeReport.store().sites.get(siteId) ?? null;
  }

  private static fresh(generation: ThemeSsrGeneration, now: number): IProgramNativeSiteRecord {
    return {
      mode: '', available: false, generation, since: now, lastPageAt: now,
      served: { native: 0, node: 0 },
      checks: { identical: 0, different: 0, notRendered: 0, failed: 0 },
      lastDifferent: null,
    };
  }

  private static store(): IProgramNativeReportStore {
    return ProgramNativeReport.kept;
  }
}
