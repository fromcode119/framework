import { AssistantChangeState } from '@ai/admin-assistant-runtime/enums/assistant-change-state.enum';
import { IAssistantChangeRow } from '@ai/admin-assistant-runtime/interfaces/assistant-change-row.interface';
import { IAssistantScreen } from '@ai/admin-assistant-runtime/interfaces/assistant-screen.interface';
import { IChatChange } from '@ai/chat/interfaces/chat-change.interface';
import { IChatPlace } from '@ai/chat/interfaces/chat-place.interface';
import { IPaneSubject } from '@ai/chat/interfaces/pane-subject.interface';
import { IValuePair } from '@ai/chat/interfaces/value-pair.interface';
import { ValueDifference } from '@ai/chat/site/value-difference';
import { ValuePairs } from '@ai/chat/site/value-pairs';

/** Everything one answer wants to change, read as one thing: its places, and where they stand together. */
export class ChangeGroup {
  readonly places: IChatPlace[];

  constructor(readonly changes: IChatChange[]) {
    this.places = changes.flatMap((change) => {
      const { preview } = change.action;
      const rows: Array<{ row: IAssistantChangeRow; leftOut: boolean }> = (preview?.rows ?? []).map((row) => ({ row, leftOut: false }));
      // Back where it stood, so every place keeps the number it had before the save.
      for (const row of preview?.leftOut ?? []) rows.splice(row.place, 0, { row, leftOut: true });
      return rows.map(({ row, leftOut }) => ({
        id: `${change.id}:${row.field}`, number: 0, change, row, leftOut, pairs: ValuePairs.of(row.before, row.after),
      }));
    }).map((place, index) => ({ ...place, number: index + 1 }));
  }

  get waiting(): IChatChange[] {
    return this.changes.filter((change) => change.state === AssistantChangeState.WAITING);
  }

  get saved(): IChatChange[] {
    return this.changes.filter((change) => change.state === AssistantChangeState.SAVED);
  }

  /** Nothing waits for an answer and something was written. */
  get done(): boolean {
    return this.waiting.length === 0 && this.saved.length > 0;
  }

  get busy(): boolean {
    return this.changes.some((change) => change.deciding);
  }

  /** The one short difference every place shares; nothing when a value is new or they differ. */
  get headline(): IValuePair | null {
    if (!this.places.length || this.places.some((place) => place.pairs.length === 0)) return null;
    return ValueDifference.shared(this.places.flatMap((place) => place.pairs));
  }

  /** The fields of a change that are still ticked. */
  ticked(change: IChatChange, unticked: ReadonlySet<string>): string[] {
    return this.places.filter((place) => place.change.id === change.id && !place.leftOut && !unticked.has(place.id)).map((place) => place.row.field);
  }

  /** What to show beside the answer: the page of the place asked for, else of the first change that has one. */
  subject(key: string, focus?: { number: number; at: number }): IPaneSubject | null {
    const asked = this.places.find((place) => place.number === focus?.number)?.change;
    const change = [asked, ...this.changes].find((entry) => entry?.action.preview?.target);
    const states = this.changes.map((entry) => entry.state.value).join();
    const target = change?.action.preview?.target;
    // Something done to a record has no value to be found on a page of the site.
    const live = this.places.filter((place) => !place.leftOut && !place.row.operation && [AssistantChangeState.WAITING, AssistantChangeState.SAVED].includes(place.change.state));
    if (!target && !live.length) return null;
    return {
      key: `${key} ${target?.path ?? ''} ${states}`,
      screen: target as IAssistantScreen | undefined,
      name: change?.action.preview?.recordName,
      places: live.map(({ number, row, pairs }) => ({ number, field: row.field, pairs })),
      done: this.done,
      focus,
    };
  }
}
