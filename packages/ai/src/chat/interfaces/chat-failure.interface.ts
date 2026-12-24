import { AssistantFailureReason } from '@ai/admin-assistant-runtime/enums/assistant-failure-reason.enum';

export interface IChatFailure {
  reason: AssistantFailureReason;
  /** The provider's own words. */
  detail: string;
}
