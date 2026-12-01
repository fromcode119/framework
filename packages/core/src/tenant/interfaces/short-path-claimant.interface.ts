import type { PluginState } from '@core/plugin/services/enums/plugin-state.enum';

/** What `fromPlugins` reads of a loaded plugin. */
export interface IShortPathClaimant {
  manifest?: { slug?: unknown; shortPaths?: unknown } | null;
  state?: PluginState;
  loadFailed?: boolean;
  registrationDeferred?: unknown;
  securityViolation?: unknown;
}
