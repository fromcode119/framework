import { Logger } from '@core/logging';
import { FeatureAccessReason } from '@core/features/enums/feature-access-reason.enum';
import { FeatureAudienceKind } from '@core/features/enums/feature-audience-kind.enum';
import { Feature } from '@core/features/feature';
import { FeatureAudience } from '@core/features/feature-audience';
import { FeatureCatalog } from '@core/features/feature-catalog';
import { FeatureComparison } from '@core/features/feature-comparison';
import { FeatureGroups } from '@core/features/feature-groups';
import { FeaturePerson } from '@core/features/feature-person';
import { FeaturePersonRoles } from '@core/features/feature-person-roles';
import { FeatureRuleStore } from '@core/features/feature-rule-store';
import { IFeatureAccessAnswer } from '@core/features/interfaces/feature-access-answer.interface';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';

/**
 * The one answer to "does this person see this feature on this site". Every place that shows or serves
 * something of a feature asks here, so no two of them can disagree.
 *
 * It fails closed: a feature nobody declares, a rule that cannot be read, a group nobody answers for and an
 * error on the way are all a no.
 */
export class FeatureAccess {
  private static readonly logger = new Logger({ namespace: 'features' });
  readonly catalog: FeatureCatalog;
  readonly rules: FeatureRuleStore;
  readonly groups: FeatureGroups;
  private readonly roles: FeaturePersonRoles;

  constructor(manager: Pick<IPluginManagerInterface, 'db' | 'getPlugins' | 'plugins' | 'themeManager'>) {
    this.catalog = new FeatureCatalog(manager);
    this.rules = new FeatureRuleStore(manager.db);
    this.groups = new FeatureGroups(manager);
    this.roles = new FeaturePersonRoles(manager.db);
  }

  async isOpen(featureId: string, userId: unknown): Promise<boolean> {
    const feature = this.catalog.find(featureId);
    return feature ? this.answers(feature, userId) : false;
  }

  /** The ids of every feature open to this person; without one, those open to everyone. */
  async openTo(userId: unknown): Promise<string[]> {
    const features = this.catalog.list();
    const open = await Promise.all(features.map((feature) => this.answers(feature, userId)));
    return features.filter((_feature, index) => open[index]).map((feature) => feature.id);
  }

  /** The content blocks a page must leave out for this person. */
  async closedBlocks(userId: unknown): Promise<Set<string>> {
    const withBlocks = this.catalog.list().filter((feature) => feature.blocks.length > 0);
    const open = await Promise.all(withBlocks.map((feature) => this.answers(feature, userId)));
    return new Set(withBlocks.filter((_feature, index) => !open[index]).flatMap((feature) => feature.blocks));
  }

  /** Who the feature is open to now. */
  async audienceOf(feature: Feature): Promise<FeatureAudience> {
    return (await this.rules.all()).get(feature.id)?.audience ?? feature.start;
  }

  /** Whether something on the site is shown to a random part of its people now: only then is a visitor pass of use. */
  async hasParts(): Promise<boolean> {
    const rules = await this.rules.all();
    return this.catalog.list().some((feature) => [FeatureAudienceKind.SHARE, FeatureAudienceKind.COMPARISON].includes(rules.get(feature.id)?.audience.kind as FeatureAudienceKind));
  }

  async explain(audience: FeatureAudience, userId: unknown, featureId: string): Promise<IFeatureAccessAnswer> {
    if (audience.kind === FeatureAudienceKind.EVERYONE) return { open: true, reason: FeatureAccessReason.EVERYONE };
    if (audience.kind === FeatureAudienceKind.NOBODY) return { open: false, reason: FeatureAccessReason.NOBODY };
    if (audience.kind === FeatureAudienceKind.SHARE || audience.kind === FeatureAudienceKind.COMPARISON) return FeatureAccess.part(audience, userId, featureId);
    const person = String(userId ?? '').trim();
    if (!person) return { open: false, reason: FeatureAccessReason.SIGNED_OUT };
    if (audience.kind === FeatureAudienceKind.PEOPLE) {
      return audience.members.includes(person) ? { open: true, reason: FeatureAccessReason.CHOSEN } : { open: false, reason: FeatureAccessReason.NOT_CHOSEN };
    }
    if (!audience.isComplete) return { open: false, reason: FeatureAccessReason.NOBODY };
    if (audience.kind === FeatureAudienceKind.ROLE) {
      return (await this.roles.of(person)).includes(audience.members[0]) ? { open: true, reason: FeatureAccessReason.HAS_ROLE } : { open: false, reason: FeatureAccessReason.NO_ROLE };
    }
    const included = await this.groups.includes(audience.members[0], person);
    if (included === null) return { open: false, reason: FeatureAccessReason.GROUP_GONE };
    return included ? { open: true, reason: FeatureAccessReason.IN_GROUP } : { open: false, reason: FeatureAccessReason.NOT_IN_GROUP };
  }

  /** Somebody who is neither signed in nor agreed to be counted is shown the usual site. */
  private static part(audience: FeatureAudience, userId: unknown, featureId: string): IFeatureAccessAnswer {
    const person = FeaturePerson.of(userId);
    if (!person) return { open: false, reason: FeatureAccessReason.SIGNED_OUT };
    if (!audience.isComplete) return { open: false, reason: FeatureAccessReason.NOBODY };
    const open = audience.kind === FeatureAudienceKind.SHARE
      ? FeaturePerson.position(featureId, person) < audience.percent
      : FeatureComparison.sideOf(audience.members[0], person) === FeatureComparison.WITH;
    return { open, reason: open ? FeatureAccessReason.IN_SHARE : FeatureAccessReason.NOT_IN_SHARE };
  }

  private async answers(feature: Feature, userId: unknown): Promise<boolean> {
    try {
      return (await this.explain(await this.audienceOf(feature), userId, feature.id)).open;
    } catch (error) {
      FeatureAccess.logger.error(`"${feature.id}" stays closed: who sees it could not be read. ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }
}
