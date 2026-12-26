/** A plugin update asked for while the platform was being updated, as it is stored until its turn comes. */
export interface IPluginUpdateRequest {
  /** Also the id of the operation it becomes. */
  id: string;
  /** The plugin, or `PluginUpdateQueue.ALL` for every available update. */
  slug: string;
  /** The version asked for; '' for every plugin's newest. */
  version: string;
  requestedAt: string;
  /** When its operation was being started. The request is removed right after. */
  takenAt?: string;
}
