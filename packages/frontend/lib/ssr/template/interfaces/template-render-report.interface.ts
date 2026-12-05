/** What the template renderer answers for one page: the HTML, the templates it used, the paths it read. */
export interface ITemplateRenderReport {
  html: string;
  templates: string[];
  reads: Record<string, string[]>;
}
