import { Enum } from '@fromcode119/react-class-components';
import { AssistantChangeState } from '@ai/admin-assistant-runtime/enums/assistant-change-state.enum';

/** What a person may answer to a proposed change, and from which state to which it moves. */
export class AssistantChangeDecision extends Enum {
  static readonly SAVE = new AssistantChangeDecision('save', AssistantChangeState.WAITING, AssistantChangeState.SAVED);
  static readonly REFUSE = new AssistantChangeDecision('refuse', AssistantChangeState.WAITING, AssistantChangeState.REFUSED);
  static readonly RESTORE = new AssistantChangeDecision('restore', AssistantChangeState.SAVED, AssistantChangeState.RESTORED);

  private constructor(value: string, readonly from: AssistantChangeState, readonly to: AssistantChangeState) {
    super(value);
  }
}
