/** What the updater last reported and what an operator asked of it, as stored. */
export interface IPlatformUpdateActivityInput {
  status: Record<string, unknown> | null;
  requested: string;
  /** The version an operator allowed "Update with restart" for; '' for none. */
  restartAllowed: string;
  installed: string;
  now?: number;
}
