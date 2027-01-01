import { AccessLevel } from '@core/plugin/context/enums/access-level.enum';
import { ApiPermissionRequirement } from '@core/plugin/context/api-permission-requirement';

/**
 * The optional first argument of a plugin route registration, declaring how the route is guarded:
 * either a coarse {@link AccessLevel} or a specific {@link ApiPermissionRequirement}.
 */
export interface IApiAccessDescriptor {
  access: AccessLevel | ApiPermissionRequirement;
  /**
   * The route's answer to an anonymous GET depends only on the site, the path, the query and the
   * locale — never on a cookie, a header or who is asking — so repeats may be served from
   * ApiResponseCache. Declare it only when that is true: a cart or anything read from a visitor's
   * cookie must not.
   */
  anonymousCache?: boolean;
  /**
   * The route belongs to the plugin's PLATFORM part: its path must start with `platform/`, the
   * manifest must declare `platform: true`, and it answers only where no site or workspace is bound.
   */
  platform?: boolean;
  /**
   * The route answers on a site that is not open to visitors yet (a private site, a workspace): an
   * address people outside the site are sent to — a link in a message, a provider's return — that
   * shows none of the site's content. Only a GET, or a POST with a parameter in its path, declared `AccessLevel.PUBLIC` (PluginOpenRoutes).
   */
  whilePrivate?: boolean;
  /**
   * The feature this route belongs to (a key of the manifest's `features`): it answers only whoever the site
   * opened the feature to, and is not found for anyone else.
   */
  feature?: string;
}
