import { FeaturePerson } from '@core/features/feature-person';
import { IFeatureComparisonTotals } from '@core/features/interfaces/feature-comparison-totals.interface';

/** One comparison of the site with and without a feature. Who sees which half is worked out, never stored. */
export class FeatureComparison {
  static readonly WITH = 'with';
  static readonly WITHOUT = 'without';

  private constructor(
    readonly id: string,
    readonly featureId: string,
    readonly goal: string,
    /** What the goal was called when it was chosen, for when the extension that counts it is gone. */
    readonly goalName: string,
    /** How many people it takes, settled before it started. */
    readonly needed: number,
    readonly startedAt: string,
    /** The totals as they stood when there were enough people; null until then. */
    readonly result: IFeatureComparisonTotals | null,
  ) {}

  /** From a raw row, whose columns are snake_case. */
  static from(row: Record<string, unknown>): FeatureComparison {
    const started = new Date(row.started_at as string);
    return new FeatureComparison(
      String(row.comparison_id ?? ''),
      String(row.feature_id ?? ''),
      String(row.goal ?? ''),
      String(row.goal_name ?? ''),
      Number(row.needed) || 0,
      Number.isNaN(started.getTime()) ? '' : started.toISOString(),
      FeatureComparison.totals(row.result),
    );
  }

  /** The half a person is in: always the same one for as long as this comparison runs. */
  static sideOf(comparisonId: string, person: string): string {
    return FeaturePerson.position(comparisonId, person) < 50 ? FeatureComparison.WITH : FeatureComparison.WITHOUT;
  }

  private static totals(value: unknown): IFeatureComparisonTotals | null {
    try {
      const totals = JSON.parse(String(value ?? '')) as IFeatureComparisonTotals | null;
      return totals?.with && totals.without ? totals : null;
    } catch {
      return null;
    }
  }
}
