import { ReactNode } from 'react';
import { FeatureAudienceKind } from '@fromcode119/core/client';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { Tabs } from '@/components/ui/view/tabs.client';
import { FeatureVisitorsNote } from '@/components/features/view/feature-visitors-note.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** How large a part of everybody sees the feature, and which people can be in it at all. */
export class FeatureShareChoice extends PureReactor {
  /** The parts to choose from, each with how it is said aloud: one person in so many. */
  private static readonly PARTS: ReadonlyArray<readonly [string, number, number]> = [['5', 1, 20], ['10', 1, 10], ['25', 1, 4], ['50', 1, 2], ['75', 3, 4]];
  static readonly FIRST = '10';

  @prop declare percent: string;
  @prop declare visitorsAreAsked: boolean;
  @prop declare onChoose: (kind: string, member: string) => void;

  @bound private choose(percent: string): void {
    this.onChoose(String(FeatureAudienceKind.SHARE.value), percent);
  }

  render(): ReactNode {
    const label = AdminI18n.t('settings.features.shareSize');
    const [, count, of] = FeatureShareChoice.PARTS.find(([percent]) => percent === this.percent) ?? [this.percent, Number(this.percent), 100];
    return (
      <>
        <div className="fc-field-stack">
          <span className="fc-field-label">{label}</span>
          <Tabs label={label} value={this.percent} onChange={this.choose} tabs={FeatureShareChoice.PARTS.map(([percent]) => ({ id: percent, label: `${percent}%` }))} />
          <p className="fc-settings-row__desc">{AdminI18n.t('settings.features.shareAbout', { count, of })}</p>
        </div>
        <FeatureVisitorsNote areAsked={this.visitorsAreAsked} />
      </>
    );
  }
}
