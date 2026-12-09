/** What `EffectiveTranslationsCache` keeps for one server dictionary, generation and locale: the inputs it was built from, and the result. */
export interface IEffectiveTranslationsEntry {
  framework: Record<string, Record<string, unknown>>;
  payloads: readonly unknown[];
  themePayloads: readonly unknown[];
  registered: Record<string, Record<string, unknown>>;
  themeRegistered: Record<string, Record<string, unknown>>;
  dictionary: Record<string, unknown>;
}
