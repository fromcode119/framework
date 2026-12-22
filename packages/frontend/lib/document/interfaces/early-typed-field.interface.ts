/** What a visitor put in a field before the storefront runtime had booted. */
export interface IEarlyTypedField {
  /** Selector of the field, by its place in the document. */
  path: string;
  value: string;
  checked: boolean;
}
