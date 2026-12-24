/** One tool the model asked for, as read from its answer. */
export interface IAgentToolCall {
  tool: string;
  input: Record<string, any>;
  /** What the change is, in the person's own language. Only a write carries it. */
  title: string;
  /** Field name → the word the person knows it by, in their language. */
  fieldNames: Record<string, string>;
}
