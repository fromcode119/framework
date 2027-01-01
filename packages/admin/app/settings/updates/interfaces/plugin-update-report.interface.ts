/** What the last automatic plugin check reported; only the api writes it. */
export interface IPluginUpdateReport {
  checkedAt: string;
  updatedAt: string;
  updated: string[];
  failed: { slug: string; error: string; needsApproval?: boolean }[];
  error: string;
}
