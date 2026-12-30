/** One value a proposed change replaces. */
export interface IAssistantChangeRow {
  field: string;
  label: string;
  before: unknown;
  after: unknown;
  /** Something that will be done, not a value that is replaced: `after` holds what it is done with, by name. */
  operation?: boolean;
}
