import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { IAssistantScreen } from '@ai/admin-assistant-runtime/interfaces/assistant-screen.interface';
import { IChatChange } from '@ai/chat/interfaces/chat-change.interface';
import { IChatFailure } from '@ai/chat/interfaces/chat-failure.interface';

/** One message on screen. */
export interface IChatEntry {
  role: AssistantRole;
  content: string;
  changes?: IChatChange[];
  /** What the answer is about. */
  screen?: IAssistantScreen;
  /** The person's message got no answer, and why. */
  failure?: IChatFailure;
}
