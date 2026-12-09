export interface IStorefrontHeaderRule {
  /** The rule as Next's config spells it. */
  source: string;
  /** Paths the rule applies to... */
  include: RegExp;
  /** ...except these. */
  exclude: RegExp[];
  headers: Array<{ key: string; value: string }>;
}
