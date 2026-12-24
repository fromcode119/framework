import { IAssistantChange } from '@ai/admin-assistant-runtime/interfaces/assistant-change.interface';
import { AssistantChangeDecision } from '@ai/admin-assistant-runtime/enums/assistant-change-decision.enum';

/** A proposed change on screen: the saved one, and what is happening to it right now. */
export interface IChatChange extends IAssistantChange {
  /** The answer being carried out. */
  deciding?: AssistantChangeDecision;
  /** The value under it was changed by somebody else, so it was not saved and shows the new one. */
  moved?: boolean;
  /** Why it could not be saved. */
  refusal?: string;
}
