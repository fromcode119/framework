import { ReactNode } from 'react';
import { FeatureAudienceKind, IFeatureAudienceRecord } from '@fromcode119/core/client';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { AdminComponent } from '@/components/view/admin-component.client';
import { EditSheet } from '@/components/ui/view/edit-sheet.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FeatureAudienceText } from '@/components/features/feature-audience-text';
import { FeaturesApiClient } from '@/components/features/features-api-client';
import { FeatureAudienceBefore } from '@/components/features/view/feature-audience-before.client';
import { FeatureAudienceFoot } from '@/components/features/view/feature-audience-foot.client';
import { FeatureAudienceChoice } from '@/components/features/view/feature-audience-choice.client';
import { FeatureComparisonResult } from '@/components/features/view/feature-comparison-result.client';
import { FeatureComparisonSetup } from '@/components/features/view/feature-comparison-setup.client';
import { FeatureShareChoice } from '@/components/features/view/feature-share-choice.client';
import { FeaturePersonCheck } from '@/components/features/view/feature-person-check.client';
import { PersonPicker } from '@/components/ui/view/person-picker.client';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IFeaturePerson } from '@/components/features/interfaces/feature-person.interface';
import { IFeaturesOverview } from '@/components/features/interfaces/features-overview.interface';

/** Who sees one feature: chosen, checked against a person, saved, or set back to what it was. */
export class FeatureAudienceSheet extends AdminComponent {
  @prop declare isOpen: boolean;
  @prop declare feature: IConsoleFeature;
  @prop declare overview: IFeaturesOverview;
  @prop declare onClose: () => void;
  @prop declare onSaved: (feature: IConsoleFeature, people: readonly IFeaturePerson[]) => void;

  /** The kinds that are one thing: a role, a group, a percent, a comparison. */
  private static readonly SINGLE: readonly unknown[] = [FeatureAudienceKind.ROLE, FeatureAudienceKind.GROUP, FeatureAudienceKind.SHARE, FeatureAudienceKind.COMPARISON].map((kind) => kind.value);

  @state private kindDraft: string | null = null;
  @state private peopleDraft: readonly IFeaturePerson[] | null = null;
  /** The role or the group chosen, by its id. */
  @state private memberDraft: string | null = null;
  /** The goal and the difference of a comparison that has not started yet. */
  @state private plan = { goal: '', difference: FeatureComparisonSetup.LARGE };
  @state private canStart = false;
  @state private typed = '';
  @state private error = '';
  @state private asking = false;
  @state private saving = false;

  private get kind(): string {
    return this.kindDraft ?? this.feature.audience.kind;
  }

  private get people(): readonly IFeaturePerson[] {
    return this.peopleDraft ?? this.named(this.feature.people);
  }

  private named(ids: readonly string[]): IFeaturePerson[] {
    // An account that left the site keeps its place, so saving another change does not drop it unsaid.
    return ids.map((id) => this.overview.people.find((person) => person.id === id) ?? { id, name: AdminI18n.t('settings.features.leftTheSite'), email: '' });
  }

  private get member(): string {
    return this.memberDraft ?? (this.kind === this.feature.audience.kind ? this.feature.audience.members[0] : '') ?? '';
  }

  /** Chosen here, and not running yet. */
  private get startsComparison(): boolean {
    return this.kind === FeatureAudienceKind.COMPARISON.value && !this.feature.comparison;
  }

  private get audience(): IFeatureAudienceRecord {
    const kind = this.kind;
    if (kind === FeatureAudienceKind.PEOPLE.value) return { kind, members: this.people.map((person) => person.id) };
    return { kind, members: FeatureAudienceSheet.SINGLE.includes(kind) && this.member ? [this.member] : [] };
  }

  private get isChanged(): boolean {
    return JSON.stringify(this.audience) !== JSON.stringify({ kind: this.feature.audience.kind, members: this.feature.audience.members });
  }

  private touch(): void {
    this.error = '';
    this.asking = false;
  }

  @bound private choose(kind: string, member?: string): void {
    this.touch();
    this.kindDraft = kind;
    this.memberDraft = member ?? (kind === FeatureAudienceKind.SHARE.value && kind !== this.feature.audience.kind ? FeatureShareChoice.FIRST : null);
  }

  @bound private choosePlan(goal: string, difference: number): void {
    this.touch();
    this.plan = { goal, difference };
  }

  @bound private onReady(ready: boolean): void {
    if (this.canStart !== ready) this.canStart = ready;
  }

  @bound private type(text: string): void {
    this.touch();
    this.typed = text;
  }

  @bound private add(person: IFeaturePerson): void {
    this.touch();
    this.typed = '';
    this.peopleDraft = [...this.people, person];
  }

  @bound private drop(person: IFeaturePerson): void {
    this.touch();
    this.peopleDraft = this.people.filter((one) => one.id !== person.id);
  }

  @bound private close(): void {
    if (this.saving) return;
    if (!this.asking && (this.isChanged || this.typed.trim())) {
      this.asking = true;
      return;
    }
    this.onClose();
  }

  /** What is missing from the choice, or '' once it can be saved. A name still in the box is added when it is somebody's. */
  private async missing(): Promise<string> {
    const typed = this.typed.trim();
    if (this.kind === FeatureAudienceKind.PEOPLE.value && typed) {
      const named = await FeaturesApiClient.personNamed(typed);
      if (!named) return AdminI18n.t('settings.features.unknownPerson', { name: typed });
      if (!this.people.some((person) => person.id === named.id)) this.add(named);
      this.typed = '';
    }
    if (this.audience.members.length) return '';
    if (this.kind === FeatureAudienceKind.PEOPLE.value) return AdminI18n.t('settings.features.choosePerson');
    if (this.startsComparison && !this.plan.goal) return AdminI18n.t('settings.features.chooseGoal');
    return this.kind === FeatureAudienceKind.ROLE.value ? AdminI18n.t('settings.features.chooseRole') : '';
  }

  private async run(write: () => Promise<IConsoleFeature>): Promise<void> {
    if (this.saving) return;
    this.touch();
    this.saving = true;
    try {
      const saved = await write();
      this.runtime?.notify?.addNotification?.({
        title: AdminI18n.t('nav.panel.who-sees-what'), type: NotificationType.SUCCESS, message: FeatureAudienceText.saved(saved, this.overview),
      });
      this.onSaved(saved, this.people);
    } catch (error: any) {
      this.error = error?.message || AdminI18n.t('common.unknownError');
    }
    this.saving = false;
  }

  @bound private save(): Promise<void> {
    return this.run(async () => {
      const missing = await this.missing();
      if (missing) throw new Error(missing);
      return this.startsComparison ? FeaturesApiClient.compare(this.feature.id, this.plan.goal, this.plan.difference) : FeaturesApiClient.save(this.feature.id, this.audience);
    });
  }

  /** What a comparison's own buttons do: saved at once, whatever else was being chosen. */
  @bound private decide(audience: IFeatureAudienceRecord): Promise<void> {
    return this.run(() => FeaturesApiClient.save(this.feature.id, audience));
  }

  /** Chooses what was there before the last change; like any other choice, it waits for Save. */
  @bound private revert(): void {
    const { kind, members } = this.feature.previous!;
    this.choose(kind, members[0]);
    if (kind === FeatureAudienceKind.PEOPLE.value) this.peopleDraft = this.named(members);
  }

  render(): ReactNode {
    const { feature, overview } = this;
    // Who falls in a random part is not chosen, so there is nobody to check.
    const part = this.kind === FeatureAudienceKind.SHARE.value || this.kind === FeatureAudienceKind.COMPARISON.value;
    const before = feature.previous && !this.isChanged && !this.typed ? feature.previous : null;
    return (
      <EditSheet isOpen={this.isOpen} title={feature.name} subtitle={feature.owner.name} onClose={this.close} error={this.error || undefined}
        note={this.asking ? <strong>{AdminI18n.t('settings.features.unsaved')}</strong> : undefined}
        foot={<FeatureAudienceFoot isRunning={Boolean(feature.comparison) && !this.isChanged} starts={this.startsComparison} canStart={this.canStart} asking={this.asking} saving={this.saving}
          onLeave={this.asking ? this.onClose : this.close} onSave={this.save} />}>
        <div className="fc-stack">
          {feature.comparison ? <FeatureComparisonResult feature={feature} standing={feature.comparison} overview={overview} saving={this.saving} onDecide={this.decide} /> : null}
          <FeatureAudienceChoice kind={this.kind} member={this.member} overview={overview} onChoose={this.choose} isCompared={Boolean(feature.comparison)} />
          {this.kind === FeatureAudienceKind.PEOPLE.value ? (
            <PersonPicker search={FeaturesApiClient.people} label={AdminI18n.t('settings.features.people')} placeholder={AdminI18n.t('settings.features.addPerson')} chosen={this.people}
              text={this.typed} onText={this.type} onAdd={this.add} onRemove={this.drop} />
          ) : null}
          {this.kind === FeatureAudienceKind.SHARE.value ? <FeatureShareChoice percent={this.member} visitorsAreAsked={overview.counted.visitors} onChoose={this.choose} /> : null}
          {this.startsComparison ? (
            <FeatureComparisonSetup feature={feature} visitorsAreAsked={overview.counted.visitors} goal={this.plan.goal} difference={this.plan.difference} onChange={this.choosePlan} onReady={this.onReady} />
          ) : null}
          {before ? <FeatureAudienceBefore value={FeatureAudienceText.of(before, overview)} saving={this.saving} onPutBack={this.revert} /> : null}
          {part ? null : <FeaturePersonCheck feature={feature} audience={this.audience} unsaved={this.isChanged} />}
        </div>
      </EditSheet>
    );
  }
}
