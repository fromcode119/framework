export interface IPluginTrendSeries {
  label: string;
  /** One numeric value per x point. */
  data: number[];
  /** Tailwind-ish hex/color for the line+fill, e.g. '#6366f1'. Defaults to indigo. */
  color?: string;
  /** How this series' values read, where one chart draws money beside counts. Defaults to the chart's own. */
  formatValue?: (value: number) => string;
}
