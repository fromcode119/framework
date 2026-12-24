import { AssistantActionType } from '@ai/admin-assistant-runtime/enums/assistant-action-type.enum';
import { IAssistantChangePreview } from '@ai/admin-assistant-runtime/interfaces/assistant-change-preview.interface';

export interface IAssistantRuntimeAction {
  type: AssistantActionType;
  collectionSlug?: string;
  data?: Record<string, any>;
  key?: string;
  value?: string;
  reason?: string;
  tool?: string;
  input?: Record<string, any>;
  /** What it will do, from a dry run. For the person only: executing reads `tool` and `input`. */
  preview?: IAssistantChangePreview;
}
