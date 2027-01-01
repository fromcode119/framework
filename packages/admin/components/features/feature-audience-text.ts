import { FeatureAudienceKind, IFeatureAudienceRecord } from '@fromcode119/core/client';
import { RoleWords } from '@/app/users/role-words';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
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

  static of(audience: IFeatureAudienceRecord, overview: Pick<IFeaturesOverview, 'roles' | 'groups'>): string {
    const [first] = audience.members;
    if (audience.kind === FeatureAudienceKind.PEOPLE.value) return AdminI18n.t('settings.features.peopleCount', { count: audience.members.length });
    if (audience.kind === FeatureAudienceKind.ROLE.value) {
      return AdminI18n.t('settings.features.roleNamed', { name: RoleWords.title(overview.roles.find((role) => role.slug === first) ?? { slug: first }) });
    }
    // A group nobody offers any more: its own id is the only name left of it.
    if (audience.kind === FeatureAudienceKind.GROUP.value) return overview.groups.find((group) => group.id === first)?.label ?? first;
    return AdminI18n.t(audience.kind === FeatureAudienceKind.EVERYONE.value ? 'settings.features.everyone' : 'settings.features.nobody');
  }

  static date(value: string): string {
    return value ? new Date(value).toLocaleString(AdminI18n.locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  }
}
