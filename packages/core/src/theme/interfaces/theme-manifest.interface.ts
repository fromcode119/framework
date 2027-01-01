import { ThemeConfigFieldType } from '@core/enums/theme-config-field-type.enum';
import { ThemeSettingType } from '@core/enums/theme-setting-type.enum';
import { IFeatureDeclaration } from '@core/features/interfaces/feature-declaration.interface';
import { RuntimeModuleKind } from '@core/plugin/services/enums/runtime-module-kind.enum';

export interface IThemeManifest {
  /**
   * Which SITE owns this theme, or absent for the platform's own.
   *
   * NOT declared by the package — a theme cannot name its own owner, or an uploaded one would simply
   * claim to be the platform's. Discovery sets it from the DIRECTORY the theme was found in, which is
   * the only thing the uploader does not control.
   */
  ownerTenantId?: string;
  slug: string;
  /** The vendor (`org.fromcode`). A theme with the same slug from another vendor is refused at install. */
  namespace?: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  updateUrl?: string; // External URL to check for updates
  layouts: {
    name: string;
    /** Text, or text per language (`{ "en": "Standard page", "bg": "Стандартна страница" }`) — the console shows its reader's. */
    label: string | Record<string, string>;
    description?: string | Record<string, string>;
  }[];
  slots?: string[]; // Defined slot names this theme provides
  overrides?: { name: string; component: string; priority?: number }[]; // Component overrides
  /** Platform features this theme needs (`PlatformFeature` values). A platform without one refuses the theme. */
  requires?: string[];
  /** What a site may open to some people before everyone (Settings → Who sees what) — see IFeatureDeclaration. */
  features?: IFeatureDeclaration[];
  dependencies?: Record<string, string>; // Plugins required by this theme
  bundledPlugins?: string[]; // Relative paths to plugin .zip or .tar.gz archives bundled inside the theme package
  seeds?: string; // Path to seed file
  variables?: Record<string, string>;
  variableSchema?: Record<string, {
    label: string;
    type: ThemeSettingType;
    description?: string;
    options?: { label: string; value: string }[];
    group?: string;
  }>;
  settingsDefaults?: Record<string, any>;
  settingsSchema?: Record<string, {
    label: string;
    type: ThemeConfigFieldType;
    description?: string;
    options?: { label: string; value: string }[];
    group?: string;
    placeholder?: string;
    integrationType?: string;
  }>;
  integrationRequirements?: {
    type: string;
    label?: string;
    description?: string;
    required?: boolean;
  }[];
  runtimeModules?: Record<string, string | { keys?: string[], type?: RuntimeModuleKind, url?: string }>;
  ui?: {
    entry?: string;
    css?: string[];
  };
  /**
   * The outside hosts the theme's pages load from or talk to (`"fonts.googleapis.com"`, `"*.example.com"`).
   * For a theme a SITE uploaded, they are the only ones its storefront may reach besides the site itself
   * and the plugins running there (StorefrontContentSecurityPolicy).
   */
  network?: { hosts?: string[] };
  /**
   * The steps of the work the theme's page for a site that is not open yet shows. Each names the theme
   * setting that holds its words, so they are edited with the theme's other settings; the operator picks
   * the current one in the site's record, `initialStage` until then.
   */
  /** `dateLocale` names the setting that says how the promised day is written (en-GB); the site's own language when it is left out. */
  holdingPage?: { dateLocale?: string; stages: { label: string; note?: string }[]; initialStage?: string };
}
