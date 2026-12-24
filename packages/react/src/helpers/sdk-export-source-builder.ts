export class SdkExportSourceBuilder {
  static readonly SDK_EXPORT_KEYS: readonly string[] = [
    'BaseRepository',
    'BaseService',
    'BaseController',
    'CoercionUtils',
    'StringUtils',
    'NumberUtils',
    'MeasurementSystemUtils',
    'PlatformCountryUtils',
    'PlatformCountrySource',
    'WidgetViewport',
    'FormatUtils',
    'ApiRequestError',
    'ApiRequestService',
    'ApiQueryUtils',
    'ApiPathUtils',
    'AdminUserClient',
    'ApiScopeClient',
    'CollectionScopeClient',
    'SettingsScopeClient',
    'SdkClient',
    'AdminGlobalClient',
    'AdminResourceClient',
    'AdminSdkClient',
    'BrowserStateClient',
    'SystemAuthClient',
    'SystemAuthSession',
    // Storefront blocks need light/dark. This list is hand-maintained and IS the frontend's import map
    // for `@fromcode119/sdk` — a plugin frontend bundle importing a name that is missing here fails to
    // load with "does not provide an export named …", and the page body renders empty.
    'ThemeMode',
    // Plugins declare their own enums as `class X extends Enum`. Without this the bundle fails to load
    // entirely with "does not provide an export named 'Enum'" — the same failure mode as any other
    // missing key here, and it takes the whole plugin down, not just the enum.
    'Enum',
    'Plugins',
    'PluginsFacade',
    'NamespacedPluginsFacade',
    'PluginsRegistry',
    'LocalizationUtils',
    'CollectionUtils',
    'PaginationUtils',
    'HookEventUtils',
    'RelationUtils',
    'ShortcodeUtils',
    'RouteUtils',
    'UrlUtils',
    'ApplicationUrlUtils',
    'RuntimeLocationUtils',
    'RenderLocationUtils',
    'PagePrefetch',
    // The marker a server-rendered loading state carries to boot the storefront at once. It was added to
    // the bridge alone, so a bundle importing it failed to load with "does not provide an export named …".
    'RuntimeBootHintConstants',
    'PublicListing',
    'PublicListingSurface',
    'PublicAssetUrlUtils',
    // The editor-session registry: a plugin's storefront bundle registers its activation params through
    // it at evaluation, so the name must resolve from `@fromcode119/sdk` in the browser as well.
    'EditorSessionParams',
    'ApiVersionUtils',
    'RuntimeBridge',
    'CoreServices',
    'MediaRelationService',
    'SystemApiPaths',
    // Installed plugin bundles import it as a value in the browser:
    // dropping it from this list killed their bundles on load with "does not provide an export named
    // 'SystemConstants'". Browser code in the framework reads the narrower constants; plugins still may.
    'SystemConstants',
    'ClientRuntimeConstants',
    'CookieConstants',
    // `IBrowserCookieOptions.sameSite` is typed as this enum, so any plugin that writes a cookie
    // through `BrowserStateClient` — a consent store, a referral-attribution store — imports it
    // as a VALUE. It was missing here, and both storefront bundles died on load with
    // "does not provide an export named 'CookieSameSite'": no consent banner, no referral capture.
    'CookieSameSite',
    'RuntimeConstants',
    'RouteConstants',
    'AccountRouteUtils',
    'FrameworkPageRecipe',
    'RealtimeRoomClient',
    // A plugin's confirmation page shows the notice a redirect carried (context.ui.noticeUrl).
    'StorefrontNoticeClient',
    'StorefrontNoticeDisplay',
    'StorefrontNoticeParam',
    'StorefrontNoticeTone',
    'PublicRouteConstants',
    'DataSourceConstants',
    'Logger',
    'LogLevel',
    'CapabilityRegistry',
    'PluginFrontendLayoutRegistrar',
    'ThemeFrontendLayoutRegistrar',
    'LayoutTargetKind',
    'ThemeOverrideRegistrar',
    'RecordVersions',
    'PluginCapability',
    'MiddlewareStage',
    'InteractiveCanvas',
    'UserAgentDeviceUtils',
    'LiveBlocks',
    'LocalizedField',
    'PublicSettings',
  ];

  static build(reactModuleAccessor: string): string {
    const scopedReactModuleAccessor = `(${reactModuleAccessor})`;
    return (
      SdkExportSourceBuilder.SDK_EXPORT_KEYS
        // The registry is populated during the pre-boot stub phase, so the accessor resolves before
        // any bundle imports this module; the null-safe ternary only guards a pathological early eval.
        .map((key) => `export const ${key} = ${scopedReactModuleAccessor} ? ${scopedReactModuleAccessor}.${key} : undefined;`)
        .join('\n') +
      `\nexport default ${scopedReactModuleAccessor};`
    );
  }
}
