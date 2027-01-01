/** What one batch of plugin updates did. */
export interface IPluginBatchOutcome {
  updated: string[];
  failed: { slug: string; error: string; needsApproval?: boolean }[];
  heldForCore?: { slug: string; version: string; required: string }[];
}
