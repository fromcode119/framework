/**
 * `@fromcode119/core/plugin-server` — the server-side classes the plugin SDK hands to plugins.
 *
 * A separate entry from the core index on purpose, like `./process` and `./client`. Every plugin runs
 * in its own process, and `@fromcode119/sdk/server` used to re-export these from the core index — so a
 * plugin importing only `BaseController` loaded the whole index, and every module it reaches, into
 * that process. Each line here names the ONE module a class lives in, so a plugin process loads what
 * it uses and nothing else. Keep it that way: never re-export a barrel from this file.
 */
export { BasePluginRouter } from '@core/base/base-plugin-router';
export { BaseRouter } from '@core/base/base-router';
export { BaseController } from '@core/base/base-controller';
export * from '@core/contracts.generated';
export { EnvConfig } from '@core/config/env';
export { EnvUtils } from '@core/utils/env-utils';
export { PluginHealthResponseBuilder } from '@core/plugin/plugin-health-response-builder';
export { PluginHealthRouteHandler } from '@core/plugin/plugin-health-route-handler';
export { Plugins } from '@core/plugin/plugins';
export { Logger } from '@core/logging';
export { ProjectPaths } from '@core/config/paths';
export { RequestContextUtils } from '@core/context/request-context';
export { MediaPathUtils } from '@core/security/media-path-utils';
export { OutboundUrlSecurityPolicy } from '@core/security/outbound-url-security-policy';
export { NetworkAddressUtils } from '@core/security/network-address-utils';
export { ServerCoreServices } from '@core/services/server-core-services';
export { SigningSecretService } from '@core/security/signing-secret-service';
export { GrantTokenService } from '@core/security/grant-token-service';
export { SystemRedirectService } from '@core/services/system-redirect-service';
export { ThemeSiteFirstVariables } from '@core/theme/theme-site-first-variables';


// zod, so a plugin can declare an event-contract schema (`context.events.define({ schema })`) against
// the SAME zod the framework validates with — a second copy would make every schema a type mismatch.
// Server-only on purpose: zod is ~59 KB and must never reach a browser bundle, so it is NOT in
// `@fromcode119/core/client`; event contracts are declared in a plugin's server registration.
export { z } from 'zod';
