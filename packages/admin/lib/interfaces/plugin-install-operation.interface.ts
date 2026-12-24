export interface IPluginInstallOperation {
  id: string;
  pluginSlug: string;
  kind: string;
  status: string;
  phase: string;
  message: string;
  messageKey?: string;
  messageParams?: Record<string, string | number>;
  startedAt: string;
  updatedAt: string;
  dependencySlugs: string[];
  migrationNames: string[];
  error?: string;
  /** A batch's updates held back because the core is too old: which, the core they need, the core running. */
  heldForCore?: { slugs: string[]; required: string; running: string };
  /** A batch's updates that failed while the rest landed or were held. */
  failedUpdates?: { slug: string; error: string }[];
  /** The plugins a batch installed a new version of. */
  updatedSlugs?: string[];
  /** Which of a batch's plugins is being updated and how many remain. Each plugin's own steps follow at once and would hide it. */
  batchStep?: Record<string, string | number>;
  /** The version each plugin of a batch is to end at, by slug. */
  targets?: Record<string, string>;
}