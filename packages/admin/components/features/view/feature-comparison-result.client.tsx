import { ReactNode } from 'react';
import { FeatureAudienceKind, FeatureComparisonVerdict, IFeatureAudienceRecord } from '@fromcode119/core/client';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { AdminFactGrid } from '@/components/ui/view/admin-fact-grid.client';
import { Button } from '@/components/ui/view/button.client';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { DataTable } from '@/components/ui/view/data-table.client';
import { ProgressBar } from '@/components/ui/view/progress-bar.client';
import { StatusCard } from '@/components/ui/view/status-card.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FeatureAudienceText } from '@/components/features/feature-audience-text';
import { FeatureVariantText } from '@/components/features/feature-variant-text';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IFeatureComparisonStanding } from '@/components/features/interfaces/feature-comparison-standing.interface';
import { IFeaturesOverview } from '@/components/features/interfaces/features-overview.interface';

/** What a comparison says so far, and what can be done about it: stop it, or give everybody the better half. */
export class FeatureComparisonResult extends PureReactor {
  @prop declare feature: IConsoleFeature;
  @prop declare standing: IFeatureComparisonStanding;
  @prop declare overview: IFeaturesOverview;
  @prop declare saving: boolean;
  /** Saves who sees the feature from now on, which ends the comparison. */
  @prop declare onDecide: (audience: IFeatureAudienceRecord) => void;

  @state private isStopping = false;

  private get winner(): (typeof FeatureVariantText.SIDES)[number] | null {
    const { verdict } = this.standing;
    if (verdict === FeatureComparisonVerdict.WITH.value) return 'with';
    return verdict === FeatureComparisonVerdict.WITHOUT.value ? 'without' : null;
  }

  private get isWaiting(): boolean {
    return this.standing.verdict === FeatureComparisonVerdict.WAITING.value;
  }

  private rate(side: (typeof FeatureVariantText.SIDES)[number]): number {
    const { people, reached } = this.standing[side];
    return people ? reached / people : 0;
  }

  private get title(): string {
    if (this.isWaiting) return AdminI18n.t('settings.features.noResult');
    return this.winner ? FeatureVariantText.say(this.feature, this.winner, 'better') : AdminI18n.t('settings.features.noDifference');
  }

  private get line(): string {
    const { standing, winner } = this;
    if (this.isWaiting) {
      const people = { people: FeatureAudienceText.number(standing.people), needed: FeatureAudienceText.number(standing.needed) };
      const left = standing.daysLeft === null ? '' : `${AdminI18n.t('settings.features.timeLeft', { time: FeatureAudienceText.span(standing.daysLeft) })} `;
      return `${AdminI18n.t('settings.features.peopleSoFar', people)} ${left}${AdminI18n.t('settings.features.untilThen')}`;
    }
    if (!winner) return AdminI18n.t('settings.features.noDifferenceHelp');
    const other = this.rate(winner === 'with' ? 'without' : 'with');
    // Nobody in the other half reached it, so how many times more often cannot be said.
    const more = other ? AdminI18n.t('settings.features.moreOften', { goal: standing.goal, percent: FeatureAudienceText.number(Math.round((this.rate(winner) / other - 1) * 100)) })
      : AdminI18n.t('settings.features.onlyThere', { goal: standing.goal });
    return `${more} ${AdminI18n.t('settings.features.notChance')}`;
  }

  private get columns(): any[] {
    const count = (value: number, digits = 0) => FeatureAudienceText.number(value, digits);
    return [
      { header: AdminI18n.t('settings.features.variant'), id: 'variant', className: 'fc-feature-variant fc-dt-wrap', accessor: (row: { side: (typeof FeatureVariantText.SIDES)[number] }) => FeatureVariantText.of(this.feature, row.side) },
      { header: AdminI18n.t('settings.features.peopleColumn'), id: 'people', className: 'text-end fc-feature-count', accessor: (row: { side: (typeof FeatureVariantText.SIDES)[number] }) => count(this.standing[row.side].people) },
      { header: AdminI18n.t('settings.features.reachedColumn'), id: 'reached', className: 'text-end fc-feature-count', accessor: (row: { side: (typeof FeatureVariantText.SIDES)[number] }) => count(this.standing[row.side].reached) },
      { header: AdminI18n.t('settings.features.ofHundred'), id: 'rate', className: 'text-end fc-feature-count', accessor: (row: { side: (typeof FeatureVariantText.SIDES)[number] }) => count(this.rate(row.side) * 100, 1) },
    ];
  }

  @bound private askToStop(): void {
    this.isStopping = true;
  }

  @bound private keepGoing(): void {
    this.isStopping = false;
  }

  @bound private stop(): void {
    this.isStopping = false;
    this.onDecide(this.standing.before);
  }

  @bound private giveAll(): void {
    this.onDecide({ kind: String(FeatureAudienceKind.EVERYONE.value), members: [] });
  }

  @bound private leaveOut(): void {
    this.onDecide({ kind: String(FeatureAudienceKind.NOBODY.value), members: [] });
  }

  private renderActions(): ReactNode {
    if (this.isWaiting) return <Button type="button" variant={ButtonVariant.OUTLINE} disabled={this.saving} onClick={this.askToStop}>{AdminI18n.t('settings.features.stop')}</Button>;
    const button = (side: (typeof FeatureVariantText.SIDES)[number], key: string, onClick: () => void) => (
      <Button key={side} type="button" variant={this.winner === side ? ButtonVariant.PRIMARY : ButtonVariant.OUTLINE} disabled={this.saving} onClick={onClick}>{FeatureVariantText.say(this.feature, side, key)}</Button>
    );
    const choices = [button('with', 'giveAll', this.giveAll), button('without', 'leave', this.leaveOut)];
    return this.winner === 'without' ? choices.reverse() : choices;
  }

  render(): ReactNode {
    const { standing } = this;
    return (
      <>
        <StatusCard tone={this.isWaiting ? 'warning' : this.winner ? 'success' : 'info'} title={this.title}
          icon={this.isWaiting ? <FrameworkIcons.Clock size={20} /> : this.winner ? <FrameworkIcons.Check size={20} /> : <FrameworkIcons.Info size={20} />}
          body={(
            <div className="fc-stack">
              {this.isWaiting ? <ProgressBar value={(standing.people / standing.needed) * 100} /> : null}
              <DataTable embedded dense cards={false} columns={this.columns} data={FeatureVariantText.SIDES.map((side) => ({ id: side, side })) as any} />
              <div className="fc-feature-actions">{this.renderActions()}</div>
            </div>
          )}>
          {this.line}
        </StatusCard>
        <div className="fc-field-stack">
          <span className="fc-field-label">{AdminI18n.t('settings.features.goal')}</span>
          <AdminFactGrid facts={[
            { key: 'goal', label: AdminI18n.t('settings.features.goalCounted'), value: standing.goal, note: standing.isGoalCounted ? undefined : AdminI18n.t('settings.features.goalGone') },
            { key: 'started', label: AdminI18n.t('settings.features.started'), value: FeatureAudienceText.date(standing.startedAt) },
          ]} />
        </div>
        <ConfirmDialog isOpen={this.isStopping} onClose={this.keepGoing} onConfirm={this.stop} title={AdminI18n.t('settings.features.stopTitle')} confirmLabel={AdminI18n.t('settings.features.stop')}
          description={AdminI18n.t('settings.features.stopHelp', { feature: this.feature.name, value: FeatureAudienceText.of(standing.before, this.overview) })} />
      </>
    );
  }
}
