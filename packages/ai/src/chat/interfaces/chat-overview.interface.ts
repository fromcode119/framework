import { IChatThread } from '@ai/chat/interfaces/chat-thread.interface';

/** What the assistant's page starts from. */
export interface IChatOverview {
  sessions: IChatThread[];
  /** Whether a model is there to answer. */
  connected: boolean;
  /** Whether this person may connect one. */
  canConnect: boolean;
}
