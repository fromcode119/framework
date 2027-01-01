import { NavGroupStrategy } from '@core/enums/nav-group-strategy.enum';
import { RuntimeModuleKind } from '@core/plugin/services/enums/runtime-module-kind.enum';
import { FieldType } from '@core/enums/field-type.enum';
import { ICollection } from '@core/collections/interfaces/collection.interface';

import { IMenuItemManifest } from '@core/interfaces/menu-item-manifest.interface';
import { ISecondaryPanelManifest } from '@core/interfaces/secondary-panel-manifest.interface';
import { IPublicRouteManifest } from '@core/interfaces/public-route-manifest.interface';
import { IDashboardWidgetManifest } from '@core/interfaces/dashboard-widget-manifest.interface';
import { IPluginNetworkDeclaration } from '@core/plugin/consent/interfaces/plugin-network-declaration.interface';
import { IFeatureDeclaration } from '@core/features/interfaces/feature-declaration.interface';
import { IPluginReadRoute } from '@core/plugin/interfaces/plugin-read-route.interface';
import { IPluginPagePrefetchEntry } from '@core/plugin/interfaces/plugin-page-prefetch-entry.interface';

export interface IPluginManifest {
  // Identity
  slug: string;                    // Unique identifier
  namespace?: string;              // Vendor / registry namespace
  name: string;                    // Human-readable name
  version: string;                 // Semver version
  main?: string;                   // Entry point file (usually index.js)
  
  // Metadata
  description?: string;
  author?: string | { name: string; email?: string; url?: string };
  license?: string;
  homepage?: string;
  repository?: string;
  updateUrl?: string; // External URL to check for updates
  
  /**
   * The slug this plugin was renamed to. Once a plugin of that slug is installed beside it (same owner),
   * the platform moves everything kept under this slug — tables, settings, sites, permissions, migration
   * ledger — to the successor and stops loading this one (see PluginSuccessionService).
   */
  replacedBy?: string;

  /**
   * The plugin has a PLATFORM part: routes registered with `{ platform: true }` answer only where no
   * site or workspace is bound (the platform's own host, or a single-site install), and
   * `context.platform` holds settings no site can read. Refused for a site-uploaded plugin.
   */
  platform?: boolean;

  /**
   * This plugin goes into a copy handed over to run on its owner's server only with a key for that
   * address (ExtensionLicenceCheck). Left out, a handed-over copy of it runs freely, always.
   */
  keyWhenHandedOver?: boolean;

  // Dependencies
  dependencies?: Record<string, string>; // pluginSlug -> semver
  peerDependencies?: Record<string, string>;

  /**
   * The platform versions this build needs. `core` is a semver RANGE (e.g. ">=0.2.603"): the plugin is
   * refused — on update and at boot — where the running core does not satisfy it, instead of installing
   * against an older core and failing with a broken bundle (`PluginCoreCompatibility`). Omitted means
   * "any core" — older plugins predate the field. Stamped by the extension release workflow from the
   * SDK the plugin was built against; raise it by hand only to require more.
   */
  engines?: { core?: string };
  
  // Capabilities & Permissions
  /**
   * Declared capabilities, as they appear in `manifest.json` — i.e. STRINGS.
   *
   * `PluginCapability` is the framework's vocabulary for these values, not the wire type: a manifest is
   * JSON, so nothing here is ever an enum member at runtime. Typing this `(PluginCapability | string)[]`
   * made every consumer handle a member that can never arrive; compare against `PluginCapability.X.value`
   * instead.
   */
  capabilities?: string[];
  permissions?: string[];
  /**
   * Where `context.fetch` may go. Required with the `network` capability: the hosts are part of what
   * an operator approves, and a request to any other host is refused (`PluginNetworkDeclaration`).
   */
  network?: IPluginNetworkDeclaration;
  /**
   * Short root addresses this plugin answers on every host of a site (`["r"]`: `https://shop.com/r/x`
   * reaches the plugin's own `/r/x` route). One or two lowercase letters; the first plugin to claim a
   * segment keeps it. Build the address with `context.tenants.shortUrl('/r/x')` — see ExtensionShortPaths.
   */
  shortPaths?: string[];
  /** Public GET routes the framework answers from the plugin's own records — see IPluginReadRoute. */
  readRoutes?: IPluginReadRoute[];
  /** What a site may open to some people before everyone (Settings → Who sees what) — see IFeatureDeclaration. */
  features?: IFeatureDeclaration[];
  
  // Hooks & Extensions
  hooks?: any;
  api?: any;
  database?: any;
  
  // Migration & Installation
  migrations?: string;             // Path to migrations folder
  seeds?: string;                  // Path to seed data

  // Metadata for Admin UI
  admin?: {
    group?: string;
    /** Short display name for the dropdown entry. Falls back to manifest.name then group. */
    label?: string;
    groupStrategy?: NavGroupStrategy | Record<string, 'dropdown' | 'section'>;
    icon?: string;
    menu?: IMenuItemManifest[];
    secondaryPanel?: ISecondaryPanelManifest;
    slots?: { slot: string; component: string; priority?: number }[];
    /** Widgets this plugin offers the dashboard — see `IDashboardWidgetManifest`. */
    widgets?: IDashboardWidgetManifest[];
    collections?: ICollection[];
    management?: {
      component?: string;
      settings?: {
        name: string;
        label: string;
        type: FieldType | string;
        description?: string;
        defaultValue?: any;
        options?: { label: string; value: any; tone?: string; reachableFrom?: string[]; confirm?: string }[];
        placeholder?: string;
      }[];
    };
  };

  // Metadata for Frontend Theme
  theme?: {
    overrides?: { name: string; component: string; priority?: number }[];
    variables?: Record<string, string>;
    settings?: {
      name: string;
      label: string;
      type: FieldType;
      description?: string;
      defaultValue?: any;
    }[];
  };

  // UI build info
  ui?: {
    entry?: string; // e.g., "dist/index.js"
    css?: string[];
    /**
     * Stylesheets for the ADMIN only. Separate from `css`, which both the admin and the storefront
     * mount: the compiled admin-UI utilities are meaningless on a public page and were downloading
     * ~79KB gzipped of admin CSS onto every storefront request when they shared one key. Mirrors the
     * `entry` / `frontendEntry` split that already separates the two bundles.
     */
    adminCss?: string[];
    assets?: string[];
    headInjections?: any[];
    /**
     * Sandboxed frames the storefront places in theme slots: `{ slot, path, height? }`, where `path` is
     * one of this plugin's own routes and `height` is in CSS pixels. The only way a plugin a SITE
     * uploaded appears on the storefront — the frame cannot see or touch the page around it.
     */
    widgets?: Array<{ slot: string; path: string; height?: number; title?: string }>;
    /**
     * Outside hosts this plugin's STOREFRONT code loads from or talks to in the visitor's browser
     * (`"js.stripe.com"`). On a site whose theme the site uploaded, the storefront allows only these,
     * the theme's own and the site itself (StorefrontContentSecurityPolicy).
     */
    storefrontHosts?: string[];
    /**
     * The name of one of this plugin's `public` settings holding further storefront hosts the SITE's
     * operator allows (`"customScriptHosts"`): a list of host strings, or of rows with a `host` field.
     * Added to `storefrontHosts` for that site only, so an operator who embeds a script from a host no
     * manifest names can let it load, and can see in the admin exactly which hosts that allows.
     */
    storefrontHostsSetting?: string;
    publicRoutes?: IPublicRouteManifest[];
    // Head-data provider contract: the plugin's own API path serving resolved head data,
    // plus the record field names it wants forwarded from the resolved content record.
    // The framework forwards declared fields opaquely — it never knows what they mean.
    headDataPath?: string;
    headDataRecordFields?: string[];
    /**
     * A route of this plugin (relative to its API base) that answers, for the site being rendered,
     * `{ headers: { <name>: <value> } }`: security headers the storefront adds to that site's pages
     * (HSTS, Content-Security-Policy, Permissions-Policy …). Only the names in
     * `DocumentResponseHeaders.ALLOWED` are honoured; anything else is dropped.
     */
    documentHeadersPath?: string;
    /** Records this plugin's own pages need in their first response — see `IPluginPagePrefetchEntry`. */
    pagePrefetch?: IPluginPagePrefetchEntry[];
  };

  // Marketplace / Organization
  category: string;                // Flexible category string
  tags?: string[];
  enabled?: boolean;
  
  // Security
  signature?: string;              // Cryptographic signature
  checksum?: string;

  // Configuration
  config?: Record<string, any>;

  /**
   * Set by the framework, never by a manifest on disk: this extension was found in the BUNDLED
   * root, so it ships inside the image. Bundled extensions are always active and can be neither
   * disabled nor removed — they are product surface, not an operator's installation.
   */
  bundled?: boolean;
  /**
   * T5: `false` (or `{ enabled: false }`) keeps the plugin in the api process ("shared") — give a `reason`,
   * the admin shows it. `{ enabled: true }` isolates it even when the platform default is shared.
   */
  sandbox?: boolean | {
    reason?: string;
    // Sandbox is enabled by default. Set `sandbox: false` to disable isolation.
    memoryLimit?: number; // In MB
    timeout?: number;     // In ms
    allowNative?: boolean; // Advanced host bridge toggle for trusted plugins.
  };

  // Runtime Bridge configurations
  runtimeModules?: Record<string, string | { keys?: string[], type?: RuntimeModuleKind, url?: string }>;

  // Entry points
  entryPoint?: string;
  uiEntryPoint?: string;

  // Collections
  collections?: string[]; // Path to collections folder or list of slugs
}
