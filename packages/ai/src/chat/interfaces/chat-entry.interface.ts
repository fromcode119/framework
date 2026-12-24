import { AssistantRole } from '@ai/enums/assistant-role.enum';
import { IChatChange } from '@ai/chat/interfaces/chat-change.interface';
import { IChatFailure } from '@ai/chat/interfaces/chat-failure.interface';

/** One message on screen. */
export interface IChatEntry {
  role: AssistantRole;
  content: string;
  changes?: IChatChange[];
  /** The person's message got no answer, and why. */
  failure?: IChatFailure;
}
