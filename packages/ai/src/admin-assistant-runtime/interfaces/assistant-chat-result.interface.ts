import { ContextLevel } from '@ai/api/forge/enums/context-level.enum';
import { IAssistantAction } from '@ai/admin-assistant-runtime/interfaces/assistant-action.interface';
import { IAssistantChatTrace } from '@ai/admin-assistant-runtime/interfaces/assistant-chat-trace.interface';
import { IAssistantPlanArtifact } from '@ai/admin-assistant-runtime/interfaces/assistant-plan-artifact.interface';
import { IAssistantUiHints } from '@ai/admin-assistant-runtime/interfaces/assistant-ui-hints.interface';
import { IAssistantSkillDefinition } from '@ai/admin-assistant-runtime/interfaces/assistant-skill-definition.interface';
import { IAssistantActionBatch } from '@ai/admin-assistant-runtime/interfaces/assistant-action-batch.interface';
import { IAssistantSessionCheckpoint } from '@ai/admin-assistant-runtime/interfaces/assistant-session-checkpoint.interface';

export interface IAssistantChatResult {
  message: string;
  actions: IAssistantAction[];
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
