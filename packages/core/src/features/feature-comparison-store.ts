import { randomBytes } from 'crypto';
import { SystemConstants } from '@core/constants/system.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { FeatureComparison } from '@core/features/feature-comparison';
import { FeaturePerson } from '@core/features/feature-person';
import { IFeatureComparisonSide } from '@core/features/interfaces/feature-comparison-side.interface';
import { IFeatureComparisonTotals } from '@core/features/interfaces/feature-comparison-totals.interface';
import { SiteContentRevision } from '@core/tenant/site-content-revision';

/**
 * The comparisons running on a site and the people counted in them (TenantScopedTables).
 *
 * Everybody who visits while one runs is counted once, in the half they fall in, whether or not they came across the
 * feature: counting only those who did would compare two different kinds of people. A person is kept as a mark that
 * means nothing elsewhere (`FeaturePerson.mark`) and only until the comparison has its answer.
 */
export class FeatureComparisonStore {
  private static readonly running = new WeakMap<object, Map<string, { revision: string; comparisons: FeatureComparison[] }>>();
  /** Marks this process already counted, so a visit of many pages writes once. Dropped whole when it grows. */
  private static counted = new Set<string>();
  private static readonly MAX_COUNTED = 50_000;
  private static readonly TABLES = SystemConstants.TABLE;

  constructor(private readonly db: any) {}

  /** Read on every page of somebody who can be counted, so it is kept until something on the site changes. */
  async all(): Promise<FeatureComparison[]> {
    const site = String(RequestContextUtils.getTenantId() ?? '');
    const revision = SiteContentRevision.current(site);
    const sites = FeatureComparisonStore.running.get(this.db) ?? new Map();
    FeatureComparisonStore.running.set(this.db, sites);
    const held = sites.get(site);
    if (held?.revision === revision) return held.comparisons;
    const comparisons = await this.read();
    sites.set(site, { revision, comparisons });
    return comparisons;
  }

  async start(featureId: string, goal: { id: string; label: string }, needed: number): Promise<string> {
    const id = randomBytes(12).toString('base64url');
    await this.db.insert(FeatureComparisonStore.TABLES.FEATURE_COMPARISONS, {
      comparison_id: id, feature_id: featureId, goal: goal.id, goal_name: goal.label, needed: String(needed), result: '', started_at: new Date(),
    });
    SiteContentRevision.bumpCurrentSite();
    return id;
  }

  /** Counts a visitor in every comparison that still waits for people. */
  async seen(person: string): Promise<void> {
    if (!person) return;
    for (const comparison of await this.all()) {
      if (comparison.result) continue;
      const mark = FeaturePerson.mark(comparison.id, person);
      if (FeatureComparisonStore.counted.has(mark)) continue;
      const known = await this.db.findOne(FeatureComparisonStore.TABLES.FEATURE_COMPARISON_PEOPLE, { comparison_id: comparison.id, person: mark });
      if (!known) await this.count(comparison, person, mark);
      if (FeatureComparisonStore.counted.size >= FeatureComparisonStore.MAX_COUNTED) FeatureComparisonStore.counted = new Set();
      FeatureComparisonStore.counted.add(mark);
    }
  }

  /** The goal was reached by whoever `people` names. Once per person; nobody who was not counted as a visitor. */
  async reached(goal: string, people: readonly string[]): Promise<void> {
    if (!people.length) return;
    for (const comparison of await this.all()) {
      if (comparison.result || comparison.goal !== goal) continue;
      for (const person of people) {
        await this.db.update(FeatureComparisonStore.TABLES.FEATURE_COMPARISON_PEOPLE,
          { comparison_id: comparison.id, person: FeaturePerson.mark(comparison.id, person) }, { reached: '1' });
      }
    }
  }

  async totals(comparison: FeatureComparison): Promise<IFeatureComparisonTotals> {
    if (comparison.result) return comparison.result;
    const [on, off] = await Promise.all([this.side(comparison.id, FeatureComparison.WITH), this.side(comparison.id, FeatureComparison.WITHOUT)]);
    return { with: on, without: off };
  }

  /** Keeps the totals the answer was given from, and forgets the people: counting on could only change a settled answer. */
  async settle(comparison: FeatureComparison, totals: IFeatureComparisonTotals): Promise<void> {
    await this.db.update(FeatureComparisonStore.TABLES.FEATURE_COMPARISONS, { comparison_id: comparison.id }, { result: JSON.stringify(totals) });
    SiteContentRevision.bumpCurrentSite();
    await this.forget(comparison.id);
  }

  /** Ends whatever runs for the feature, with the totals as they stand. */
  async end(featureId: string): Promise<void> {
    for (const comparison of (await this.read()).filter((entry) => entry.featureId === featureId)) {
      const totals = await this.totals(comparison);
      await this.db.update(FeatureComparisonStore.TABLES.FEATURE_COMPARISONS, { comparison_id: comparison.id }, { result: JSON.stringify(totals), ended_at: new Date() });
      await this.forget(comparison.id);
    }
    SiteContentRevision.bumpCurrentSite();
  }

  private async read(): Promise<FeatureComparison[]> {
    const rows: Record<string, unknown>[] = await this.db.find(FeatureComparisonStore.TABLES.FEATURE_COMPARISONS);
    return rows.filter((row) => !row.ended_at).map((row) => FeatureComparison.from(row));
  }

  private async count(comparison: FeatureComparison, person: string, mark: string): Promise<void> {
    const row = { comparison_id: comparison.id, person: mark, side: FeatureComparison.sideOf(comparison.id, person), reached: '0', seen_at: new Date() };
    try {
      await this.db.insert(FeatureComparisonStore.TABLES.FEATURE_COMPARISON_PEOPLE, row);
    } catch (error) {
      // Two pages opened at once: the other one counted them.
      if (!(await this.db.findOne(FeatureComparisonStore.TABLES.FEATURE_COMPARISON_PEOPLE, { comparison_id: comparison.id, person: mark }))) throw error;
    }
  }

  private async side(comparisonId: string, side: string): Promise<IFeatureComparisonSide> {
    const where = { comparison_id: comparisonId, side };
    const [people, reached] = await Promise.all([
      this.db.count(FeatureComparisonStore.TABLES.FEATURE_COMPARISON_PEOPLE, { where }),
      this.db.count(FeatureComparisonStore.TABLES.FEATURE_COMPARISON_PEOPLE, { where: { ...where, reached: '1' } }),
    ]);
    return { people: Number(people) || 0, reached: Number(reached) || 0 };
  }

  private async forget(comparisonId: string): Promise<void> {
    await this.db.delete(FeatureComparisonStore.TABLES.FEATURE_COMPARISON_PEOPLE, { comparison_id: comparisonId });
  }
}
