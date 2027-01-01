import { FeatureAudienceKind, FeatureComparisonVerdict, IFeatureAudienceRecord } from '@fromcode119/core/client';
import { RoleWords } from '@/app/users/role-words';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IFeaturesOverview } from '@/components/features/interfaces/features-overview.interface';

/** Who sees a feature, in the few words a list, a button's answer and "Before:" all use. */
export class FeatureAudienceText {
  private static readonly TONES: Readonly<Record<string, string>> = {
    [FeatureAudienceKind.NOBODY.value]: 'default',
    [FeatureAudienceKind.EVERYONE.value]: 'success',
    [FeatureAudienceKind.PEOPLE.value]: 'warning',
  };

  static tone(audience: IFeatureAudienceRecord): string {
    return FeatureAudienceText.TONES[audience.kind] ?? 'info';
  }

  /** The same for a feature as it is saved, where a comparison also says how far it got. */
  static toneOf(feature: IConsoleFeature): string {
    if (!feature.comparison) return FeatureAudienceText.tone(feature.audience);
    return feature.comparison.verdict === FeatureComparisonVerdict.WAITING.value ? 'warning' : 'success';
  }

  static ofFeature(feature: IConsoleFeature, overview: Pick<IFeaturesOverview, 'roles' | 'groups'>): string {
    const { comparison } = feature;
    if (!comparison) return FeatureAudienceText.of(feature.audience, overview);
    if (comparison.verdict !== FeatureComparisonVerdict.WAITING.value) return AdminI18n.t('settings.features.comparisonDone');
    return AdminI18n.t('settings.features.comparisonAt', { percent: Math.min(99, Math.floor((comparison.people / comparison.needed) * 100)) });
  }

  static of(audience: IFeatureAudienceRecord, overview: Pick<IFeaturesOverview, 'roles' | 'groups'>): string {
    const [first] = audience.members;
    if (audience.kind === FeatureAudienceKind.PEOPLE.value) return AdminI18n.t('settings.features.peopleCount', { count: audience.members.length });
    if (audience.kind === FeatureAudienceKind.ROLE.value) {
      return AdminI18n.t('settings.features.roleNamed', { name: RoleWords.title(overview.roles.find((role) => role.slug === first) ?? { slug: first }) });
    }
    if (audience.kind === FeatureAudienceKind.SHARE.value) return AdminI18n.t('settings.features.sharePercent', { percent: first });
    if (audience.kind === FeatureAudienceKind.COMPARISON.value) return AdminI18n.t('settings.features.comparison');
    // A group nobody offers any more: its own id is the only name left of it.
    if (audience.kind === FeatureAudienceKind.GROUP.value) return overview.groups.find((group) => group.id === first)?.label ?? first;
    return AdminI18n.t(audience.kind === FeatureAudienceKind.EVERYONE.value ? 'settings.features.everyone' : 'settings.features.nobody');
  }

  /** What is said once a choice is saved. A comparison just saved has only begun. */
  static saved(feature: IConsoleFeature, overview: Pick<IFeaturesOverview, 'roles' | 'groups'>): string {
    if (feature.comparison) return AdminI18n.t('settings.features.comparisonStarted', { feature: feature.name });
    return AdminI18n.t('settings.features.saved', { feature: feature.name, value: FeatureAudienceText.of(feature.audience, overview) });
  }

  static date(value: string): string {
    return value ? new Date(value).toLocaleString(AdminI18n.locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  }

  static number(value: number, digits = 0): string {
    return value.toLocaleString(AdminI18n.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  /** A stretch of time said roughly, in the largest unit it has at least two of. */
  static span(days: number): string {
    const [unit, size] = [['year', 365], ['month', 30], ['week', 7]].find(([, length]) => days >= 2 * Number(length)) ?? ['day', 1];
    return Math.max(1, Math.round(days / Number(size))).toLocaleString(AdminI18n.locale, { style: 'unit', unit: String(unit), unitDisplay: 'long' });
  }
}
