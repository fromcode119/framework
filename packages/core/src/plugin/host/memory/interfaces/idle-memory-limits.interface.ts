/** When a process gives memory back (`PluginGuestIdleMemory`), counted between two checks. */
export interface IIdleMemoryLimits {
  /** Less processor time than this since the last check is a quiet moment. */
  quietMs: number;
  /** Processor time that leaves enough behind to be worth releasing again; Infinity: only growth counts. */
  workMs: number;
  /** Growth since the last release that is worth one whatever the work took. */
  grownBytes: number;
  /** The least time between two releases; none when it is left out. */
  betweenMs?: number;
}
