import { FeatureAudience } from '@core/features/feature-audience';

/** What a site chose for one feature. */
export class FeatureRule {
  private constructor(
    readonly featureId: string,
    readonly audience: FeatureAudience,
    /** The choice before this one, to go back to. */
    readonly previous: FeatureAudience,
    /** The people chosen last, kept while the feature is open to somebody else, so they need not be found again. */
    readonly people: readonly string[],
    /** What the feature and its extension were called when it was last saved, for a rule whose extension is gone. */
    readonly name: unknown,
    readonly ownerName: string,
    readonly changedAt: string,
  ) {}

  /** From a raw row, whose columns are snake_case. */
  static from(row: Record<string, unknown>): FeatureRule {
    const at = new Date(row.updated_at as string);
    return new FeatureRule(
      String(row.feature_id ?? ''),
      FeatureAudience.from(row.audience),
      FeatureAudience.from(row.previous),
      FeatureAudience.from({ kind: 'people', members: FeatureRule.text(row.people) }).members,
      FeatureRule.text(row.name),
      String(row.owner_name ?? ''),
      Number.isNaN(at.getTime()) ? '' : at.toISOString(),
    );
  }

  /** A name is stored as JSON, because it may be text per language. */
  private static text(value: unknown): unknown {
    try {
      return JSON.parse(String(value ?? ''));
    } catch {
      return String(value ?? '');
    }
  }
}
