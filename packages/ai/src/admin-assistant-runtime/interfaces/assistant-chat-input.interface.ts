import { AssistantRole } from '@ai/enums/assistant-role.enum';

import { IAssistantSessionCheckpoint } from '@ai/admin-assistant-runtime/interfaces/assistant-session-checkpoint.interface';

export interface IAssistantChatInput {
  message: string;
  /** The language the console is shown in, as a tag such as `bg`. */
  locale?: string;
  provider?: string;
  history?: Array<{ role?: AssistantRole; content?: string }>;
  agentMode?: string;
  maxIterations?: number;
  maxDurationMs?: number;
  allowedTools?: string[];
  skillId?: string;
  sessionId?: string;
  continueFrom?: boolean;
  checkpoint?: IAssistantSessionCheckpoint;
}
