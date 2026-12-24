import { ContextLevel } from '@ai/api/forge/enums/context-level.enum';
import { IAssistantRuntimeAction } from '@ai/admin-assistant-runtime/interfaces/assistant-runtime-action.interface';
import { IAssistantScreen } from '@ai/admin-assistant-runtime/interfaces/assistant-screen.interface';
import { IAssistantChatTrace } from '@ai/admin-assistant-runtime/interfaces/assistant-chat-trace.interface';
import { IAssistantPlanArtifact } from '@ai/admin-assistant-runtime/interfaces/assistant-plan-artifact.interface';
import { IAssistantUiHints } from '@ai/interfaces/assistant-ui-hints.interface';
import { IAssistantSkillDefinition } from '@ai/admin-assistant-runtime/interfaces/assistant-skill-definition.interface';
import { IAssistantActionBatch } from '@ai/interfaces/assistant-action-batch.interface';
import { IAssistantSessionCheckpoint } from '@ai/admin-assistant-runtime/interfaces/assistant-session-checkpoint.interface';

export interface IAssistantChatResult {
  message: string;
  actions: IAssistantRuntimeAction[];
  /** What the answer is about, when it looked something up. */
  screen?: IAssistantScreen;
  model: string;
  agentMode: ContextLevel;
  done: boolean;
  traces: IAssistantChatTrace[];
  plan?: IAssistantPlanArtifact;
  ui?: IAssistantUiHints;
  actionBatch?: IAssistantActionBatch;
  skill?: IAssistantSkillDefinition;
  sessionId?: string;
  checkpoint?: IAssistantSessionCheckpoint;
  iterations?: number;
  loopCapReached?: boolean;
}
