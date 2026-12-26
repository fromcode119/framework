/** Records a plugin keeps under its own word for the only site. */
export interface ISiteLabel {
  plugin: string;
  table: string;
  column: string;
  value: string;
  rows: number;
}
