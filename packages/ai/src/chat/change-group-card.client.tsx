import { ReactNode } from 'react';
import { FrameworkIcons } from '@fromcode119/react';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { AssistantChangeDecision } from '@ai/admin-assistant-runtime/enums/assistant-change-decision.enum';
import { AssistantChangeState } from '@ai/admin-assistant-runtime/enums/assistant-change-state.enum';
import { AssistantChangePart } from '@ai/api/helpers/assistant-change-part';
import { ChangeGroup } from '@ai/chat/change-group';
import { ChatWords } from '@ai/chat/chat-words';
import { IChatHost } from '@ai/chat/interfaces/chat-host.interface';
import { IChatKit } from '@ai/chat/interfaces/chat-kit.interface';
import { IChatPlace } from '@ai/chat/interfaces/chat-place.interface';
import { AiText } from '@ai/i18n/ai-text';

/** One answer's changes on one card, with one answer to them. */
export class ChangeGroupCard extends PureReactor {
  /** A setting is its own name; it belongs to no record. */
  private static readonly SETTING = 'settings.set';

  @prop declare kit: IChatKit;
  @prop declare host: IChatHost;
  @prop declare group: ChangeGroup;
  /** The places the person took the tick off, by id. */
  @prop declare unticked: ReadonlySet<string>;
  @prop declare onTick: (placeId: string) => void;
  @prop declare onShow: (number: number) => void;
  @prop declare onDecide: (group: ChangeGroup, decision: AssistantChangeDecision) => void;
  @prop declare top?: ReactNode;

  render(): ReactNode {
    const { ChangeCard } = this.kit;
    const { group } = this;
    const { headline } = group;
    const waiting = group.waiting.length > 0;
    return (
      <ChangeCard
        top={this.top}
        headline={headline ?? undefined}
        title={headline || group.places.length < 2 ? undefined : AiText.t('ai.changeCount', { count: group.places.length })}
        rows={group.places.map((place) => this.row(place, Boolean(headline), waiting && group.places.length > 1))}
        onTick={this.onTick}
        tickLabel={AiText.t('ai.include')}
        onOpenRow={this.show}
        beforeLabel={AiText.t(group.done ? 'ai.was' : 'ai.now')}
        afterLabel={AiText.t(group.done ? 'ai.now' : 'ai.willBe')}
        note={this.note}
        done={group.done}
        foot={this.renderFoot()}
      />
    );
  }

  private row(place: IChatPlace, said: boolean, choose: boolean): Record<string, unknown> {
    const { row, change, leftOut } = place;
    const { preview } = change.action;
    const still = change.state === AssistantChangeState.WAITING;
    const setting = change.action.tool === ChangeGroupCard.SETTING ? this.host.settingName(row.field) : null;
    const label = setting || (preview?.target && this.host.fieldName(preview.target.collectionSlug ?? '', row.field)) || row.label;
    const name = setting ? undefined : preview?.recordName || (preview?.title === label ? undefined : preview?.title);
    return {
      id: place.id, number: place.number, label, place: name,
      ...(said ? {} : { before: this.isNew(place) ? undefined : this.say(place, row.before), after: row.operation && row.after === undefined ? undefined : this.say(place, row.after) }),
      ticked: choose && still && !leftOut && ((preview?.rows.length ?? 0) < 2 || AssistantChangePart.isSeparable(change)) ? !this.unticked.has(place.id) : undefined,
      quiet: leftOut || change.state === AssistantChangeState.REFUSED || change.state === AssistantChangeState.RESTORED,
    };
  }

  private isNew({ row }: IChatPlace): boolean {
    return row.before === null || row.before === undefined;
  }

  /** Of a long value only the pieces that differ; the tags as well when nothing else does. */
  private say({ row, pairs }: IChatPlace, value: unknown): string {
    if (row.operation) return ChatWords.details(value);
    if (typeof row.before === 'object' && row.before !== null && pairs.length) return pairs.map((pair) => (value === row.before ? pair.before : pair.after)).join('\n');
    return ChatWords.differOnlyInTags(row.before, row.after) ? String(value) : ChatWords.value(value);
  }

  private get note(): string | null {
    const refused = this.group.changes.find((change) => change.refusal);
    if (refused) return AiText.t('ai.changeRefused', { detail: refused.refusal });
    return this.group.changes.some((change) => change.moved) ? AiText.t('ai.changeMoved') : null;
  }

  @bound private show(placeId: string): void {
    const place = this.group.places.find((entry) => entry.id === placeId);
    if (place) this.onShow(place.number);
  }

  private renderFoot(): ReactNode {
    const { group } = this;
    const answer = (decision: AssistantChangeDecision, variant: string, words: string, disabled = false) => (
      <this.kit.Button
        variant={variant}
        disabled={disabled || (group.busy && !group.changes.some((change) => change.deciding === decision))}
        isLoading={group.changes.some((change) => change.deciding === decision)}
        onClick={() => this.onDecide(group, decision)}
      >{words}</this.kit.Button>
    );
    if (group.waiting.length) {
      const all = group.places.filter((place) => !place.leftOut && place.change.state === AssistantChangeState.WAITING);
      const chosen = all.filter((place) => !this.unticked.has(place.id)).length;
      const words = all.length === 1 ? AiText.t('ai.decision.save') : chosen === all.length ? AiText.t('ai.saveAll') : AiText.t('ai.saveChosen', { count: chosen });
      return <>{answer(AssistantChangeDecision.SAVE, 'primary', words, chosen === 0)}{answer(AssistantChangeDecision.REFUSE, 'secondary', AiText.t('ai.decision.refuse'))}</>;
    }
    const last = group.changes[group.changes.length - 1];
    return (
      <>
        <p className="fc-change-card__state">{group.done ? <FrameworkIcons.Check size={20} /> : null}{AiText.t(`ai.state.${(group.saved[0] ?? last).state.value}`)}</p>
        {group.saved.some((change) => change.undo) ? answer(AssistantChangeDecision.RESTORE, 'secondary', AiText.t('ai.decision.restore')) : null}
      </>
    );
  }
}
