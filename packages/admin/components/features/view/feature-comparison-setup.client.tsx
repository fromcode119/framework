import { ReactNode } from 'react';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { AdminFactGrid } from '@/components/ui/view/admin-fact-grid.client';
import { InlineTip } from '@/components/ui/view/inline-tip.client';
import { Loader } from '@/components/ui/view/loader.client';
import { RadioGroup } from '@/components/ui/view/radio-group.client';
import { Select } from '@/components/ui/view/select.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FeatureAudienceText } from '@/components/features/feature-audience-text';
import { FeaturesApiClient } from '@/components/features/features-api-client';
import { FeatureVariantText } from '@/components/features/feature-variant-text';
import { FeatureVisitorsNote } from '@/components/features/view/feature-visitors-note.client';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IConsoleFeatureGoal } from '@/components/features/interfaces/console-feature-goal.interface';

/** What is compared, by which goal, and how long an answer takes: everything there is to know before a comparison starts. */
export class FeatureComparisonSetup extends PureReactor {
  static readonly LARGE = 50;
  /** From here on waiting is the problem, and the note says what shortens it. */
  private static readonly LONG_DAYS = 60;

  @prop declare feature: IConsoleFeature;
  @prop declare visitorsAreAsked: boolean;
  @prop declare goal: string;
  @prop declare difference: number;
  @prop declare onChange: (goal: string, difference: number) => void;
  /** Whether there is anything to press Start for: with a goal still to choose, pressing says so. */
  @prop declare onReady: (ready: boolean) => void;

  @state private goals: readonly IConsoleFeatureGoal[] | null = null;
  @state private error = '';

  async componentDidMount(): Promise<void> {
    try {
      this.goals = await FeaturesApiClient.goals();
    } catch (error: any) {
      this.error = error?.message || AdminI18n.t('common.unknownError');
    }
  }

  componentDidUpdate(): void {
    this.onReady(Boolean(this.goals?.length) && (!this.goal || Boolean(this.size?.people)));
  }

  private get size(): { people: number; days: number | null } | undefined {
    return this.goals?.find((goal) => goal.id === this.goal)?.sizes.find((size) => size.difference === this.difference);
  }

  @bound private chooseGoal(goal: string): void {
    this.onChange(goal, this.difference);
  }

  @bound private chooseDifference(difference: string): void {
    this.onChange(this.goal, Number(difference));
  }

  private renderNote(): ReactNode {
    const { size } = this;
    if (!size) return null;
    if (!size.people) return <InlineTip variant="warning" label={AdminI18n.t('settings.features.howLong')}>{AdminI18n.t('settings.features.goalNeverReached')}</InlineTip>;
    const days = size.days ?? 0;
    return (
      <InlineTip label={AdminI18n.t('settings.features.howLong')}>
        {AdminI18n.t('settings.features.neededPeople', { people: FeatureAudienceText.number(Number(size.people.toPrecision(2))), time: FeatureAudienceText.span(days) })}
        {days >= FeatureComparisonSetup.LONG_DAYS ? ` ${AdminI18n.t('settings.features.neededLess')}` : ''}
      </InlineTip>
    );
  }

  render(): ReactNode {
    const { goals, feature } = this;
    if (this.error) return <InlineTip variant="error" label={AdminI18n.t('settings.features.goal')}>{this.error}</InlineTip>;
    if (!goals) return <Loader label={AdminI18n.t('common.loading')} />;
    if (!goals.length) return <InlineTip variant="warning" label={AdminI18n.t('settings.features.goal')}>{AdminI18n.t('settings.features.noGoals')}</InlineTip>;
    const differenceLabel = AdminI18n.t('settings.features.difference');
    return (
      <>
        <div className="fc-field-stack">
          <span className="fc-field-label">{AdminI18n.t('settings.features.compared')}</span>
          <AdminFactGrid facts={FeatureVariantText.SIDES.map((side) => ({ key: side, label: AdminI18n.t(`settings.features.half.${side}`), value: FeatureVariantText.of(feature, side) }))} />
        </div>
        <Select label={AdminI18n.t('settings.features.goalWanted')} placeholder={AdminI18n.t('settings.features.goalChoose')} value={this.goal} onChange={this.chooseGoal}
          options={goals.map((goal) => ({ value: goal.id, label: goal.label }))} />
        <div className="fc-field-stack">
          <span className="fc-field-label">{differenceLabel}</span>
          <RadioGroup boxed label={differenceLabel} value={String(this.difference)} onChange={this.chooseDifference}
            options={['50', '25', '10'].map((value) => ({ value, label: AdminI18n.t(`settings.features.differences.${value}`), description: AdminI18n.t(`settings.features.differences.${value}Help`) }))} />
        </div>
        {this.renderNote()}
        <FeatureVisitorsNote areAsked={this.visitorsAreAsked} />
      </>
    );
  }
}
