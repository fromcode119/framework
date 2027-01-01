import { IRuntimeBridgeInstallArgs } from '@react/interfaces/runtime-bridge-install-args.interface';
import { AdminComponentRegistry } from '@react/admin-component-registry';
import { AsyncDataController } from '@react/async-data-controller';
import { DebouncedSearchController } from '@react/debounced-search-controller';
import { AccountRouteUtils, AdminGlobalClient, AdminResourceClient, AdminSdkClient, AdminUserClient, ApiPathUtils, ApiQueryUtils, ApiRequestError, ApiRequestService, ApiScopeClient, ApiVersionUtils, ApplicationUrlUtils, BaseController, BaseRepository, BaseService, BrowserStateClient, CapabilityRegistry, ClientRuntimeConstants, CoercionUtils, CollectionScopeClient, CollectionUtils, CookieConstants, CookieSameSite, CoreServices, DataSourceConstants, EditorSessionParams, FormatUtils, FrameworkPageRecipe, HookEventUtils, InteractiveCanvas, LayoutTargetKind, LiveBlocks, LocalizationUtils, LocalizedField, LogLevel, Logger, MeasurementSystemUtils, MediaRelationService, MiddlewareStage, NamespacedPluginsFacade, NumberUtils, PaginationUtils, PlatformCountrySource, PlatformCountryUtils, PluginCapability, PluginFrontendLayoutRegistrar, Plugins, PluginsFacade, PluginsRegistry, PublicAssetUrlUtils, PublicRouteConstants, PublicSettings, RealtimeRoomClient, RecordVersions, StorefrontNoticeClient, StorefrontNoticeDisplay, StorefrontNoticeParam, StorefrontNoticeTone, RelationUtils, RouteConstants, RouteUtils, PagePrefetch, PublicListing, PublicListingSurface, RenderLocationUtils, RuntimeBootHintConstants, RuntimeBridge, RuntimeConstants, RuntimeLocationUtils, SdkClient, SettingsScopeClient, ShortcodeUtils, StringUtils, SystemAuthClient, SystemAuthSession, SystemApiPaths, SystemConstants, ThemeFrontendLayoutRegistrar, ThemeMode, UrlUtils, UserAgentDeviceUtils, WidgetViewport } from '@fromcode119/core/client';
import { ContextBridge } from '@react/context-bridge';
import { PluginUiRegistrar } from '@react/plugin-ui-registrar';
import { PluginDefaultStyle } from '@react/view/plugin-default-style';
import { FeatureGate } from '@react/features/feature-gate';
import { OpenFeatures } from '@react/features/open-features';
import { VisitorConsent } from '@react/features/visitor-consent';
import { FrameworkTranslations } from '@react/i18n/framework-translations';
import { PushDevice } from '@react/push/push-device';
import { ContextHooks } from '@react/context-hooks/context-hooks';
import { ThemeOverrideRegistrar } from '@react/theme-override-registrar';
import { LazyComponentLoaderService } from '@react/lazy-component-loader-service';
import { LazyLoadClass } from '@react/lazy-load-class';
import { PageStyleContext } from '@react/page-style-context';
import { PageStyleProvider } from '@react/page-style-provider';
import { PageStyleHooks } from '@react/page-style-hooks';
import { SystemShortcodes } from '@react/system-shortcodes';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
import { PluginRuntimeProvider } from '@react/view/plugin-runtime-provider.client';
import { PluginComponent } from '@react/view/plugin-component.client';
import { ThemeRuntimeContext } from '@react/theme-runtime/theme-runtime-context';
import { ThemeComponent } from '@react/theme-runtime/theme-component';
import { ThemeProvider } from '@react/theme-runtime/theme-provider';
import { ThemeLayoutShell } from '@react/theme-runtime/theme-layout-shell';
import { AuthWords } from '@react/auth/auth-words';
import { ThemeEditorSession } from '@react/theme-runtime/theme-editor-session';
import { NullPluginsFacade } from '@react/theme-runtime/null-plugins-facade';

export class BridgeObjectBuilder {
  // buildRegisterMethods() is REMOVED — ContextBridge now owns args directly via
  // ContextBridge.install(), called from ContextRuntimeBridge.installRuntimeBridge().
  static build(args: IRuntimeBridgeInstallArgs): Record<string, unknown> {
    return {
      ...BridgeObjectBuilder.buildIconRefs(args),
      ...BridgeObjectBuilder.buildRuntimeStateRefs(args),
      ...BridgeObjectBuilder.buildUtilRefs(args),
      ...BridgeObjectBuilder.buildSdkRefs(),
    };
  }

  private static buildIconRefs(args: IRuntimeBridgeInstallArgs): Record<string, unknown> {
    return {
      React: args.ReactRef,
      ReactDOM: args.ReactDOMRef,
      ReactDom: args.ReactDOMRef,
      Slot: args.Slot,
      Override: args.Override,
      AccountShell: args.AccountShell,
      SlotsContext: args.SlotsContext,
      Platform: args.Platform,
      AccountShellDefault: args.AccountShellDefault,
      AccountSectionRegistry: args.AccountSectionRegistry,
      AccountSection: args.AccountSection,
      AccountSectionIcons: args.AccountSectionIcons,
      AccountShellSkeleton: args.AccountShellSkeleton,
      AccountShellPlaceholder: args.AccountShellPlaceholder,
      AccountClass: args.AccountClass,
      DateField: args.DateField,
      SelectField: args.SelectField,
      TokenEmailPreferencesPanel: args.TokenEmailPreferencesPanel,
      AuthMode: args.AuthMode,
      AuthShell: args.AuthShell,
      AuthSocialSignIn: args.AuthSocialSignIn,
      RecordsHub: args.RecordsHub,
      ReactPrimitives: args.ReactPrimitives,
      Reactor: args.Reactor,
      PureReactor: args.PureReactor,
      Provider: args.Provider,
      Bridge: args.Bridge,
      Enum: args.Enum,
      Context: args.Context,
      prop: args.prop,
      state: args.state,
      bound: args.bound,
      watch: args.watch,
      ref: args.ref,

      getIcon: args.getIcon,
      IconRegistry: args.FrameworkIconRegistry,
      FrameworkIconRegistry: args.FrameworkIconRegistry,
      FrameworkIcons: args.FrameworkIcons,
      IconNames: args.IconNames,
      createProxyIcon: args.createProxyIcon,
      RootFramework: args.RootFramework,
    };
  }

  /**
   * Provider-backed entries, resolved at CALL time through `ContextBridge` rather than captured from
   * `args`. A bundle's import-map module binds these ONCE, when it first evaluates; under the islands
   * runtime that is against the PRE-BOOT bridge, before any provider exists. Forwarding keeps a binding
   * taken then pointing at whatever install is current — the live provider's `t` and `loadConfig` —
   * instead of the stand-ins it was made against.
   */
  private static buildRuntimeStateRefs(args: IRuntimeBridgeInstallArgs): Record<string, unknown> {
    return {
      getState: () => ContextBridge.getState(),
      loadConfig: (...loadArgs: unknown[]) => ContextBridge.loadConfig(...loadArgs),
      isReady: args.isReady,
      t: (key: string, params?: Record<string, unknown>, defaultValue?: string) => ContextBridge.t(key, params, defaultValue),
    };
  }

  private static buildUtilRefs(args: IRuntimeBridgeInstallArgs): Record<string, unknown> {
    return {
      ContextBridge,
      PluginUiRegistrar,
      ContextHooks,
      SystemShortcodes,
      AdminComponentRegistry,
      AsyncDataController,
      DebouncedSearchController,
      LazyComponentLoaderService,
      LazyLoadClass,
      PluginsProvider: args.PluginsProvider,
      CollectionQueryUtils: args.CollectionQueryUtils,
      BrowserLocalization: args.BrowserLocalization,
      PageStyleContext,
      PageStyleProvider,
      PageStyleHooks,
      PluginRuntimeContext,
      PluginRuntimeProvider,
      PluginComponent,
      PluginDefaultStyle,
      FeatureGate,
      OpenFeatures,
      VisitorConsent,
      FrameworkTranslations,
      PushDevice,
    };
  }

  private static buildSdkRefs(): Record<string, unknown> {
    return {
      BaseRepository,
      BaseService,
      BaseController,
      CoercionUtils,
      StringUtils,
      NumberUtils,
      MeasurementSystemUtils,
      PlatformCountryUtils,
      PlatformCountrySource,
      WidgetViewport,
      FormatUtils,
      ApiRequestError,
      ApiRequestService,
      ApiQueryUtils,
      ApiPathUtils,
      AdminUserClient,
      ApiScopeClient,
      CollectionScopeClient,
      SettingsScopeClient,
      SdkClient,
      AdminGlobalClient,
      AdminResourceClient,
      AdminSdkClient,
      BrowserStateClient,
     
      SystemAuthClient,
      SystemAuthSession,
      ThemeMode,
      Plugins,
      PluginsFacade,
      NamespacedPluginsFacade,
      PluginsRegistry,
      RouteUtils,
      UrlUtils,
      ApplicationUrlUtils,
      RuntimeLocationUtils,
      RenderLocationUtils,
      PagePrefetch,
      PublicListing,
      PublicListingSurface,
      PublicAssetUrlUtils,
      EditorSessionParams,
      ApiVersionUtils,
      LocalizationUtils,
      CollectionUtils,
      HookEventUtils,
      PaginationUtils,
      RelationUtils,
      ShortcodeUtils,
      RuntimeBridge,
      CoreServices,
      MediaRelationService,
      SystemApiPaths,
      SystemConstants,
      ClientRuntimeConstants,
      CookieConstants,
      CookieSameSite,
      RuntimeConstants,
      RuntimeBootHintConstants,
      RouteConstants,
      AccountRouteUtils,
      FrameworkPageRecipe,
      RealtimeRoomClient,
      StorefrontNoticeClient,
      StorefrontNoticeDisplay,
      StorefrontNoticeParam,
      StorefrontNoticeTone,
      PublicRouteConstants,
      DataSourceConstants,
      Logger,
      LogLevel,
      CapabilityRegistry,
      PluginFrontendLayoutRegistrar,
      ThemeFrontendLayoutRegistrar,
      LayoutTargetKind,
      ThemeOverrideRegistrar,
      // The theme runtime. A theme bundle imports these from `@fromcode119/react` through the import map,
      // which resolves to this object: an export that is in the package index but not here is `undefined` in the browser.
      ThemeRuntimeContext,
      ThemeComponent,
      ThemeProvider,
      ThemeLayoutShell,
      AuthWords,
      ThemeEditorSession,
      NullPluginsFacade,
      RecordVersions,
      PluginCapability,
      MiddlewareStage,
      InteractiveCanvas,
      UserAgentDeviceUtils,
      LiveBlocks,
      LocalizedField,
      PublicSettings,
    };
  }
}
