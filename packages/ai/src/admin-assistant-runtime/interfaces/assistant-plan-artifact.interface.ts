import { AssistantPlanStatus } from '@ai/admin-assistant-runtime/enums/assistant-plan-status.enum';
import { ComplexityTier } from '@ai/api/forge/enums/complexity-tier.enum';
import { IAssistantRuntimeAction } from '@ai/admin-assistant-runtime/interfaces/assistant-runtime-action.interface';
import { IAssistantPlanStep } from '@ai/admin-assistant-runtime/interfaces/assistant-plan-step.interface';

export interface IAssistantPlanArtifact {
  id: string;
  status: AssistantPlanStatus;
  goal: string;
  summary: string;
  steps: IAssistantPlanStep[];
  actions: IAssistantRuntimeAction[];
  risk: ComplexityTier;
  previewReady: boolean;
  createdAt: string;
  updatedAt: string;
}
