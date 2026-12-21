import { TenantKind } from '@core/tenant/tenant-kind';

/**
 * What an appearance declares when it is a PRODUCT's console — the tenant it stands up: the plugins
 * that product runs, and whether the customer gets a workspace (a console, no storefront) or a site
 * (a public website rendered by a theme, managed from the same console). Lives in the appearance's own
 * `appearance.json`, never in the framework, which names no plugin, theme or appearance. What it creates
 * is locked to this appearance (a workspace by its kind, a site by its `admin_appearance` setting).
 */
export interface IAppearanceWorkspaceDeclaration {
  /** Shown on the "New site" form as the preset's name; the appearance's name when absent. */
  label?: string;
  description?: string;
  /** Plugin slugs the tenant starts with; ones not installed are reported at creation, never skipped. */
  plugins: string[];
  /** `site` sells each customer a public website, `workspace` (the default when the block names none) a console only. */
  kind?: TenantKind;
  /** The theme a sold site renders with. Required for a `site`, refused for a `workspace`. */
  theme?: string;
}
