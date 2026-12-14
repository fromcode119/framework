/** What a save of the plugin settings form sends. */
export class PluginSettingsSubmission {
  /**
   * The values minus every saved secret left blank: the server never sends a secret to the browser, so
   * its box is empty, and an empty value on the way back means "remove it".
   */
  static of(settings: Record<string, any>, savedSecretFields: Set<string>): Record<string, any> {
    return Object.fromEntries(Object.entries(settings).filter(([name, value]) => value !== '' || !savedSecretFields.has(name)));
  }
}
