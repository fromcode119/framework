import { PluginRemoteCallRoot } from '@core/plugin/host/enums/plugin-remote-call-root.enum';

/**
 * The calls through which a plugin DECLARES something to the api — and which therefore have to be
 * declared again to an api that takes over a running plugin process.
 *
 * A plugin's `onInit` fills registries that live only in the api's memory: its collections, its
 * settings schema, its translations, its providers. They used to go to the api as ordinary calls, so
 * nothing in the plugin process knew what it had declared, and an api that attached to a process it
 * did not start would have had none of them. These calls now travel as recorded registrations
 * (`PluginGuestRegistrationKind.DECLARATION`): the api runs them exactly as before, and the process
 * keeps them, so they can be replayed.
 *
 * Only declarations belong here, never writes. Replaying a write would repeat it after the operator
 * may have changed the value since; a declaration only says what the plugin is. Calls that store
 * their result in the database (`people.register`, `settings.set`) already outlive the api and are
 * deliberately NOT listed. `PluginDeclarationsCoverage` (tests) fails when a `register*` method
 * appears on the plugin context without being listed here or there.
 */
export class PluginDeclarations {
  /** `[namespace, method]` on the plugin context; a dotted namespace is a nested one. */
  static readonly CALLS: ReadonlyArray<readonly [string, string]> = [
    ['collections', 'register'],
    // Adding fields to ANOTHER plugin's collection lives only in the api's memory too. Unlisted, an api
    // that took over running processes had every collection without the fields others extend it with —
    // gone from the form, reads and filters after each api restart.
    ['collections', 'extend'],
    ['collections', 'extendPublicContent'],
    ['settings', 'register'],
    ['i18n', 'registerTranslations'],
    ['i18n', 'registerTranslationsFromDirectory'],
    ['email', 'registerCategory'],
    // The email catalog is in-memory too: unlisted, an api restart under running plugin processes empties it.
    ['email', 'registerTemplate'],
    // An alert sent to the administrators fills the same in-memory registry; without this an api restart
    // under running plugin processes drops every plugin's alerts from each administrator's profile.
    ['notifications', 'registerAdminAlert'],
    ['entityRecords', 'registerProvider'],
    ['entityFacts', 'registerProvider'],
    ['attention', 'registerProvider'],
    ['integrations', 'registerType'],
    ['integrations', 'registerProvider'],
    ['sms', 'registerProvider'],
    ['ui', 'registerHeadInjection'],
    // NESTED, and named in full. Listed as `people.registerSource` it matched no call: an api that took
    // over running plugin processes knew no plugin's personal data, and an erasure left all of it behind.
    ['people.personalData', 'registerSource'],
    ['platform', 'registerSettings'],
    ['platform', 'onDelivery'],
    // The capability registry is in-memory too. Sent as a bare call, a provider an isolated plugin offered
    // was gone after every api restart that took its process over: consumers listing the capability saw
    // none until the plugin happened to restart.
    ['capabilities', 'provide'],
  ];

  /**
   * `[registry, method]` on the platform's core services — registries a plugin fills through `CoreServices`
   * (`PluginGuestCoreBridge`). A withdrawal is listed too: replayed in order, the record ends where the
   * plugin left it.
   */
  static readonly CORE_CALLS: ReadonlyArray<readonly [string, string]> = [
    ['defaultPageContracts', 'register'],
    ['defaultPageContracts', 'unregisterByPlugin'],
    ['assistantVocabulary', 'register'],
  ];

  /** Registration-named methods whose effect is stored in the database, so nothing is lost with the api. */
  static readonly PERSISTED: ReadonlyArray<readonly [string, string]> = [
    ['people', 'register'],
    ['peopleFields', 'register'],
  ];

  /** Whether `<root>.<namespace>.<method>(…)` is one of the declarations (`root` a `PluginRemoteCallRoot` value). */
  static isDeclaration(namespace: string, method: string, root: string = String(PluginRemoteCallRoot.CONTEXT.value)): boolean {
    const calls = root === String(PluginRemoteCallRoot.CORE.value) ? PluginDeclarations.CORE_CALLS : PluginDeclarations.CALLS;
    return calls.some(([listed, name]) => listed === namespace && name === method);
  }
}
