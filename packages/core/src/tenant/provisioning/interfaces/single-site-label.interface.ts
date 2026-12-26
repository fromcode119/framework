/** Records a plugin filed under a word of its own while the deployment had one site. */
export interface ISingleSiteLabel {
  plugin: string;
  table: string;
  column: string;
  value: string;
  rows: number;
}
