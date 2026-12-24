import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { IAssistantScreen } from '@ai/admin-assistant-runtime/interfaces/assistant-screen.interface';
import { IAssistantChange } from '@ai/admin-assistant-runtime/interfaces/assistant-change.interface';

export interface IAssistantHistoryEntry {
  role: AssistantRole;
  content: string;
  /** The changes this answer proposed, with what the person decided about each. */
  changes?: IAssistantChange[];
  /** What this answer was about, to be shown beside it again. */
  screen?: IAssistantScreen;
}
