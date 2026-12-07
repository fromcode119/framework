/** Plugin updates a batch left behind because the running core is too old for them — one notice, not one line per plugin. */
export interface IPluginCoreHoldSummary {
  /** Every plugin whose newer version waits for the core. */
  slugs: string[];
  /** The lowest core version that runs ALL of them (the highest of their minimums), e.g. "0.2.721". */
  required: string;
  /** The core this installation runs. */
  running: string;
}
