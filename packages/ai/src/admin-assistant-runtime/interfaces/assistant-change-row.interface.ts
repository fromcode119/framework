/** One value a proposed change replaces. */
export interface IAssistantChangeRow {
  field: string;
  label: string;
  before: unknown;
  after: unknown;
}
