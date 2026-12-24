import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { IAssistantChange } from '@ai/admin-assistant-runtime/interfaces/assistant-change.interface';

export interface IAssistantHistoryEntry {
  role: AssistantRole;
  content: string;
  /** The changes this answer proposed, with what the person decided about each. */
  changes?: IAssistantChange[];
}
