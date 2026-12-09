export interface IStorefrontHeaderRule {
  /** The rule as Next's config spells it. */
  source: string;
  /** The same rule as a regular expression, for the server that does not use Next. */
  pattern: RegExp;
  headers: Array<{ key: string; value: string }>;
}
