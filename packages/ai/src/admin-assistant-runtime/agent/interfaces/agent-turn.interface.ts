import { IAgentToolCall } from '@ai/admin-assistant-runtime/agent/interfaces/agent-tool-call.interface';

/** One answer of the model: what it says, and what it wants looked up or prepared next. */
export interface IAgentTurn {
  message: string;
  toolCalls: IAgentToolCall[];
  /** The model's own reading of the message: "change", "look" (something the site holds) or "talk". */
  asked: string;
  /** It began the agreed JSON and did not manage it: nothing in it is meant for the person. */
  unreadable?: boolean;
}
