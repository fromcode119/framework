/**
 * The guest telling the host "I registered something that the host must forward to me".
 *
 * These are the six places where a FUNCTION crosses the contract: the guest keeps the function under
 * `handlerId` and the host registers a forwarding stand-in on the real context. Routes carry no
 * handler id — the host forwards them over HTTP to the guest's socket by path.
 */
export interface IPluginGuestRegistration {
  /** A `PluginGuestRegistrationKind` VALUE — the message is serialised, so it travels as its string. */
  kind: string;
  handlerId?: string;
  /** route / use */
  method?: string;
  path?: string;
  access?: unknown;
  /** route: the descriptor's `anonymousCache` (IApiAccessDescriptor). */
  anonymousCache?: boolean;
  /** route: the descriptor's `platform` (IApiAccessDescriptor). */
  platform?: boolean;
  /** route: the descriptor's `whilePrivate` (IApiAccessDescriptor). */
  whilePrivate?: boolean;
  /** route: the descriptor's `feature` (IApiAccessDescriptor). */
  feature?: string;
  /** middleware */
  middleware?: { id: string; priority?: number; stage: string; pathIncludes?: string[] };
  /** hook */
  event?: string;
  /** scheduler */
  name?: string;
  schedule?: string;
  options?: Record<string, unknown>;
  /** mcp-tools: the tool definitions with `handlerId` in place of `handler` */
  tools?: Array<Record<string, unknown> & { handlerId: string }>;
  /** gate / canonical-path registry key */
  key?: string;
  /** A declaration's call on the plugin context: `[namespace, method(args)]` (`PluginDeclarations`). */
  steps?: Array<{ name: string; args?: unknown[] }>;
  /** Where a declaration's call starts on the api (`PluginRemoteCallRoot`); the plugin context when absent. */
  root?: string;
  /** The invocation it was made in (`PluginGuestRemote.currentToken`), set on the wire only; none outside one. */
  token?: string;
}
