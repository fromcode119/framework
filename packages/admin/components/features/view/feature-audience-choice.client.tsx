import { ReactNode } from 'react';
import { FeatureAudienceKind } from '@fromcode119/core/client';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { RoleWords } from '@/app/users/role-words';
import { RadioGroup } from '@/components/ui/view/radio-group.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { IFeatureRole } from '@/components/features/interfaces/feature-role.interface';
import { IFeaturesOverview } from '@/components/features/interfaces/features-overview.interface';

/** The kinds of people a feature can be open to, and the role when that is the kind. A group an extension offers is a choice of its own. */
export class FeatureAudienceChoice extends PureReactor {
  private static readonly GROUP = `${FeatureAudienceKind.GROUP.value}:`;

  @prop declare kind: string;
  @prop declare member: string;
  @prop declare overview: IFeaturesOverview;
  @prop declare onChoose: (kind: string, member?: string) => void;
  /** A comparison runs for this feature: it stays a choice even where nothing counts goals any more. */
  @prop declare isCompared: boolean;

  private get options(): Array<{ value: string; label: string; description: string; disabled?: boolean }> {
    const canCompare = this.overview.counted.goals || this.isCompared;
    const option = (kind: FeatureAudienceKind, key: string) => ({ value: kind.value, label: AdminI18n.t(`settings.features.${key}`), description: AdminI18n.t(`settings.features.${key}Help`) });
    return [
      option(FeatureAudienceKind.NOBODY, 'nobody'),
      option(FeatureAudienceKind.PEOPLE, 'people'),
      option(FeatureAudienceKind.ROLE, 'role'),
      ...this.overview.groups.map((group) => ({ value: `${FeatureAudienceChoice.GROUP}${group.id}`, label: group.label, description: AdminI18n.t('settings.features.groupHelp') })),
      option(FeatureAudienceKind.SHARE, 'share'),
      { ...option(FeatureAudienceKind.COMPARISON, 'compare'), ...(canCompare ? {} : { description: AdminI18n.t('settings.features.compareNotCounted'), disabled: true }) },
      option(FeatureAudienceKind.EVERYONE, 'everyone'),
    ];
  }

  @bound private choose(value: string): void {
    if (value.startsWith(FeatureAudienceChoice.GROUP)) this.onChoose(FeatureAudienceKind.GROUP.value, value.slice(FeatureAudienceChoice.GROUP.length));
    else this.onChoose(value);
  }

  @bound private chooseRole(slug: string): void {
    this.onChoose(FeatureAudienceKind.ROLE.value, slug);
  }

  private static holders(role: IFeatureRole): string {
    const names = role.names.join(', ');
    const count = AdminI18n.t('settings.features.roleHolders', { count: role.users });
    return names ? `${count} · ${names}${role.users > role.names.length ? '…' : ''}` : count;
  }

  render(): ReactNode {
    const label = AdminI18n.t('settings.features.whoSees');
    const roleLabel = AdminI18n.t('settings.features.chosenRole');
    return (
      <>
        <div className="fc-field-stack">
          <span className="fc-field-label">{label}</span>
          <RadioGroup boxed label={label} options={this.options} onChange={this.choose}
            value={this.kind === FeatureAudienceKind.GROUP.value ? `${FeatureAudienceChoice.GROUP}${this.member}` : this.kind} />
        </div>
        {this.kind === FeatureAudienceKind.ROLE.value ? (
          <div className="fc-field-stack">
            <span className="fc-field-label">{roleLabel}</span>
            <RadioGroup boxed label={roleLabel} value={this.member} onChange={this.chooseRole}
              options={this.overview.roles.map((role) => ({ value: role.slug, label: RoleWords.title(role), description: FeatureAudienceChoice.holders(role) }))} />
          </div>
        ) : null}
      </>
    );
  }
}
