import { SystemConstants } from '@core/constants/system.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { Feature } from '@core/features/feature';
import { FeatureAudienceKind } from '@core/features/enums/feature-audience-kind.enum';
import { FeatureAudience } from '@core/features/feature-audience';
import { FeatureRule } from '@core/features/feature-rule';
import { SiteContentRevision } from '@core/tenant/site-content-revision';

/**
 * The choices a site made, one row per feature. The rows are the site's own (TenantScopedTables), so the same
 * feature may be open on one site and closed on another.
 *
 * Read on every gated request, so a site's rows are kept until something on the site changes: the revision is
 * counted by every api process, and a saved choice bumps it. A read that fails is not kept and is thrown on.
 */
export class FeatureRuleStore {
  private static readonly kept = new WeakMap<object, Map<string, { revision: string; rules: Map<string, FeatureRule> }>>();

  constructor(private readonly db: any) {}

  async all(): Promise<Map<string, FeatureRule>> {
    const site = String(RequestContextUtils.getTenantId() ?? '');
    const revision = SiteContentRevision.current(site);
    const sites = FeatureRuleStore.kept.get(this.db) ?? new Map();
    FeatureRuleStore.kept.set(this.db, sites);
    const held = sites.get(site);
    if (held?.revision === revision) return held.rules;
    const rows: Record<string, unknown>[] = await this.db.find(SystemConstants.TABLE.FEATURE_RULES);
    const rules = new Map(rows.map((row) => FeatureRule.from(row)).map((rule) => [rule.featureId, rule]));
    sites.set(site, { revision, rules });
    return rules;
  }

  /** The choice as it is now, from the database: what a change starts from. */
  async current(featureId: string): Promise<FeatureRule | null> {
    const row = await this.db.findOne(SystemConstants.TABLE.FEATURE_RULES, { feature_id: featureId });
    return row ? FeatureRule.from(row) : null;
  }

  async save(feature: Feature, audience: FeatureAudience): Promise<void> {
    const rule = await this.current(feature.id);
    const people = [audience, rule?.audience].find((choice) => choice?.kind === FeatureAudienceKind.PEOPLE)?.members ?? rule?.people ?? [];
    const values = {
      audience: JSON.stringify(audience.toRecord()),
      previous: JSON.stringify((rule?.audience ?? feature.start).toRecord()),
      people: JSON.stringify(people),
      name: JSON.stringify(feature.declaration.name),
      owner_name: feature.ownerName,
      updated_at: new Date(),
    };
    if (rule) await this.db.update(SystemConstants.TABLE.FEATURE_RULES, { feature_id: feature.id }, values);
    else await this.db.insert(SystemConstants.TABLE.FEATURE_RULES, { feature_id: feature.id, ...values });
    SiteContentRevision.bumpCurrentSite();
  }

  async remove(featureId: string): Promise<void> {
    await this.db.delete(SystemConstants.TABLE.FEATURE_RULES, { feature_id: featureId });
    SiteContentRevision.bumpCurrentSite();
  }
}
