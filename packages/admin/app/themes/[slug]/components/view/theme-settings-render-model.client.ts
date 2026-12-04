import { ThemeSettingType, type ThemeMode } from '@fromcode119/core/client';
import type { ThemeSettingsTab } from '@/app/themes/[slug]/enums/theme-settings-tab.enum';
import type { ITheme } from '@/app/themes/[slug]/interfaces/theme.interface';
import type { IThemeSettingsPageView } from '@/app/themes/[slug]/interfaces/theme-settings-page-view.interface';
import { ThemeLocalizedText } from '@/lib/theme-localized-text';
import { ThemeVariableControl } from '@/lib/theme-variable-control';
import { ThemePreviewUtils } from '@/lib/theme-preview-utils';
import { ThemePreviewSwatch } from '@/app/themes/[slug]/theme-preview-swatch';
import { ThemeSettingsSection } from '@/app/themes/[slug]/theme-settings-section';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The render-time derived model for the theme settings page (grouped variables/settings, preview
 * palette, live preview url), extracted from the former 1000-line `render()`.
 *
 * A real class, not a bag of `any`: every field below is typed, so a view that renders one into JSX is
 * checked against `ReactNode` — which is exactly what an untyped `themeDetail.state` (a `ThemeState`
 * Enum instance) slipped past on its way to "Minified React error #31".
 *
 * Built ONLY once the page has a loaded theme: the caller narrows `themeDetail` and passes it in, so
 * `themeDetail` here is non-null and no view needs `?.` on it. The old builder returned a half-filled
 * object during loading that nothing ever read.
 */
export class ThemeSettingsRenderModel {
  readonly adminTheme: ThemeMode;
  readonly themeDetail: ITheme;
  readonly marketplaceVersion: string | null;
  readonly activeTab: ThemeSettingsTab;
  readonly tempVariables: Record<string, string>;
  readonly tempDefaultLayout: string;
  readonly tempSettings: Record<string, unknown>;
  /** Settings the site has actually stored, as opposed to `settingsDefaults` from theme.json. */
  readonly storedSettings: Record<string, unknown>;

  /** Variable keys bucketed by their schema `group` — one card per group in the variables panel. */
  readonly groupedVariables: Record<string, string[]>;
  readonly allVarKeys: string[];
  /** Settings keys bucketed by their schema `group` — one section per group in the extensions panel. */
  readonly groupedThemeSettings: Record<string, string[]>;
  readonly themeSettingsSchema: NonNullable<ITheme['settingsSchema']>;
  readonly allThemeSettingKeys: string[];
  readonly integrationRequirements: NonNullable<ITheme['integrationRequirements']>;

  /** The theme's own colour variables, live from the editor — the Visual Preview card's only source. */
  readonly previewSwatches: ThemePreviewSwatch[];
  readonly livePreviewUrl: string;

  /** The Settings tab's second row — one entry per variable group, then the layout, then the theme's settings. */
  readonly sections: ThemeSettingsSection[];
  /** The section `?section=` names, or the first one when it names none. */
  readonly currentSection: ThemeSettingsSection;

  static build(page: IThemeSettingsPageView, themeDetail: ITheme): ThemeSettingsRenderModel {
    return new ThemeSettingsRenderModel(page, themeDetail);
  }

  private constructor(page: IThemeSettingsPageView, themeDetail: ITheme) {
    this.adminTheme = page.adminTheme;
    this.themeDetail = themeDetail;
    this.marketplaceVersion = page.marketplaceVersion;
    this.activeTab = page.activeTab;
    this.tempVariables = page.tempVariables;
    this.tempDefaultLayout = page.tempDefaultLayout;
    this.tempSettings = page.tempSettings;
    this.storedSettings = (page.dbConfig.settings as Record<string, unknown> | undefined) ?? {};

    // A localized setting stores its other languages in sibling variables; the setting's own control edits
    // them, so they are not listed again as separate fields.
    const localizedKeys = Object.entries(themeDetail.variableSchema ?? {})
      .filter(([key, schema]) => ThemeVariableControl.resolveType(schema?.type, this.tempVariables[key]) === ThemeSettingType.LOCALIZED_TEXT)
      .map(([key]) => key);
    this.allVarKeys = Object.keys(this.tempVariables).filter((key) => !ThemeLocalizedText.isLanguageVariable(key, localizedKeys));
    this.groupedVariables = ThemeSettingsRenderModel.bucketByGroup(
      this.allVarKeys,
      (key) => themeDetail.variableSchema?.[key]?.group,
      { General: [] },
    );

    this.themeSettingsSchema = themeDetail.settingsSchema || {};
    this.allThemeSettingKeys = Array.from(
      new Set([...Object.keys(this.themeSettingsSchema), ...Object.keys(this.tempSettings)]),
    );
    this.groupedThemeSettings = ThemeSettingsRenderModel.bucketByGroup(
      this.allThemeSettingKeys,
      (key) => this.themeSettingsSchema[key]?.group,
      {},
    );

    this.integrationRequirements = Array.isArray(themeDetail.integrationRequirements)
      ? themeDetail.integrationRequirements
      : [];

    // `tempVariables` is already `{...theme.variables, ...savedConfig.variables}`, so it IS the complete
    // declared set with the operator's overrides on top — there is no separate defaults source to merge.
    this.previewSwatches = ThemePreviewSwatch.listFrom(this.tempVariables, themeDetail.variableSchema);

    this.livePreviewUrl = ThemePreviewUtils.normalizePreviewUrl(
      this.tempSettings.previewUrl || this.tempSettings.siteUrl,
      themeDetail.settingsDefaults?.previewUrl || themeDetail.settingsDefaults?.siteUrl,
      page.pluginSettings,
      page.siteStorefrontUrl,
    );

    this.sections = [
      ...Object.entries(this.groupedVariables)
        .filter(([, keys]) => keys.length > 0)
        .map(([group]) => ThemeSettingsSection.forVariables(group, group === 'General' ? AdminI18n.t('themes.general') : group)),
      ThemeSettingsSection.layout(AdminI18n.t('themes.layoutSection')),
      ...(this.allThemeSettingKeys.length ? [ThemeSettingsSection.extensions(AdminI18n.t('themes.extensionsSection'))] : []),
    ];
    this.currentSection = this.sections.find((section) => section.id === page.activeSection) ?? this.sections[0];
  }

  /** Bucket `keys` by the group each declares, falling back to the "General" bucket. */
  private static bucketByGroup(
    keys: string[],
    groupOf: (key: string) => string | undefined,
    seed: Record<string, string[]>,
  ): Record<string, string[]> {
    const grouped: Record<string, string[]> = { ...seed };
    for (const key of keys) {
      const group = groupOf(key) || 'General';
      if (!grouped[group]) grouped[group] = [];
      grouped[group].push(key);
    }
    return grouped;
  }
}
