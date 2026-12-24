import { AssistantChangeState } from '@ai/admin-assistant-runtime/enums/assistant-change-state.enum';
import { IAssistantRuntimeAction } from '@ai/admin-assistant-runtime/interfaces/assistant-runtime-action.interface';

/** A change the assistant prepared, kept with the message that proposed it. */
export interface IAssistantChange {
  id: string;
  state: AssistantChangeState;
  action: IAssistantRuntimeAction;
  /** Puts the old values back; there once the change is saved, for the changes that can be taken back. */
  undo?: IAssistantRuntimeAction;
}
