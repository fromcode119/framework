/** A value the template renderer keeps between renders under `name`, sent to it once. */
export interface ISharedTemplateValue {
  name: string;
  value: unknown;
}
