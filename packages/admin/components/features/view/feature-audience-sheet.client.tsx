import { ReactNode } from 'react';
import { FeatureAudienceKind, IFeatureAudienceRecord } from '@fromcode119/core/client';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { AdminComponent } from '@/components/view/admin-component.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { EditSheet } from '@/components/ui/view/edit-sheet.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FeatureAudienceText } from '@/components/features/feature-audience-text';
import { FeaturesApiClient } from '@/components/features/features-api-client';
import { FeatureAudienceChoice } from '@/components/features/view/feature-audience-choice.client';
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

  @state private kindDraft: string | null = null;
  @state private peopleDraft: readonly IFeaturePerson[] | null = null;
  /** The role or the group chosen, by its id. */
  @state private memberDraft: string | null = null;
  @state private typed = '';
  @state private error = '';
  @state private asking = false;
  @state private saving = false;

  private get kind(): string {
    return this.kindDraft ?? this.feature.audience.kind;
  }

  private get people(): readonly IFeaturePerson[] {
    if (this.peopleDraft) return this.peopleDraft;
    return this.named(this.feature.people);
  }

  private named(ids: readonly string[]): IFeaturePerson[] {
    // An account that left the site keeps its place, so saving another change does not drop it unsaid.
    return ids.map((id) => this.overview.people.find((person) => person.id === id) ?? { id, name: AdminI18n.t('settings.features.leftTheSite'), email: '' });
  }

  private get member(): string {
    return this.memberDraft ?? (this.kind === this.feature.audience.kind ? this.feature.audience.members[0] : '') ?? '';
  }

  private get audience(): IFeatureAudienceRecord {
    const kind = this.kind;
    if (kind === FeatureAudienceKind.PEOPLE.value) return { kind, members: this.people.map((person) => person.id) };
    if (kind === FeatureAudienceKind.ROLE.value || kind === FeatureAudienceKind.GROUP.value) return { kind, members: this.member ? [this.member] : [] };
    return { kind, members: [] };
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
    this.memberDraft = member ?? null;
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
      const named = (await FeaturesApiClient.people(typed)).filter((person) => [person.name, person.email].some((text) => text.toLowerCase() === typed.toLowerCase()));
      if (named.length !== 1) return AdminI18n.t('settings.features.unknownPerson', { name: typed });
      if (!this.people.some((person) => person.id === named[0].id)) this.add(named[0]);
      this.typed = '';
    }
    if (this.audience.members.length) return '';
    if (this.kind === FeatureAudienceKind.PEOPLE.value) return AdminI18n.t('settings.features.choosePerson');
    return this.kind === FeatureAudienceKind.ROLE.value ? AdminI18n.t('settings.features.chooseRole') : '';
  }

  private async run(write: () => Promise<IConsoleFeature>): Promise<void> {
    try {
      const saved = await write();
      this.runtime?.notify?.addNotification?.({
        title: AdminI18n.t('nav.panel.who-sees-what'), type: NotificationType.SUCCESS,
        message: AdminI18n.t('settings.features.saved', { feature: saved.name, value: FeatureAudienceText.of(saved.audience, this.overview) }),
      });
      this.onSaved(saved, this.people);
    } catch (error: any) {
      this.error = error?.message || AdminI18n.t('common.unknownError');
    }
  }

  @bound private async save(): Promise<void> {
    if (this.saving) return;
    this.touch();
    this.saving = true;
    await this.run(async () => {
      const missing = await this.missing();
      if (missing) throw new Error(missing);
      return FeaturesApiClient.save(this.feature.id, this.audience);
    });
    this.saving = false;
  }

  /** Chooses what was there before the last change; like any other choice, it waits for Save. */
  @bound private revert(): void {
    const { kind, members } = this.feature.previous!;
    this.choose(kind, members[0]);
    if (kind === FeatureAudienceKind.PEOPLE.value) this.peopleDraft = this.named(members);
  }

  private renderFoot(): ReactNode {
    return (
      <>
        <Button type="button" variant={ButtonVariant.OUTLINE} disabled={this.saving} onClick={this.asking ? this.onClose : this.close}>
          {AdminI18n.t(this.asking ? 'settings.features.discard' : 'common.cancel')}
        </Button>
        <Button type="button" variant={ButtonVariant.PRIMARY} isLoading={this.saving} onClick={this.save}>{AdminI18n.t('common.save')}</Button>
      </>
    );
  }

  render(): ReactNode {
    const { feature, overview } = this;
    const before = feature.previous && !this.isChanged && !this.typed ? feature.previous : null;
    return (
      <EditSheet isOpen={this.isOpen} title={feature.name} subtitle={feature.owner.name} onClose={this.close} error={this.error || undefined}
        note={this.asking ? <strong>{AdminI18n.t('settings.features.unsaved')}</strong> : undefined} foot={this.renderFoot()}>
        <div className="fc-stack">
          <FeatureAudienceChoice kind={this.kind} member={this.member} overview={overview} onChoose={this.choose} />
          {this.kind === FeatureAudienceKind.PEOPLE.value ? (
            <PersonPicker search={FeaturesApiClient.people} label={AdminI18n.t('settings.features.people')} placeholder={AdminI18n.t('settings.features.addPerson')} chosen={this.people}
              text={this.typed} onText={this.type} onAdd={this.add} onRemove={this.drop} />
          ) : null}
          {before ? (
            <div className="fc-feature-before">
              <span>{AdminI18n.t('settings.features.before', { value: FeatureAudienceText.of(before, overview) })}</span>
              <Button type="button" variant={ButtonVariant.OUTLINE} disabled={this.saving} onClick={this.revert}>{AdminI18n.t('settings.features.putBack')}</Button>
            </div>
          ) : null}
          <FeaturePersonCheck feature={feature} audience={this.audience} unsaved={this.isChanged} />
        </div>
      </EditSheet>
    );
  }
}
