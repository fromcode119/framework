export { FrameworkIcons } from '@react/icons/view/framework-icons.client';
export { FrameworkIconRegistry } from '@react/icons/framework-icon-registry';

export { PluginsProvider } from '@react/context/view/plugins-provider.client';
export { ContextHooks } from '@react/context-hooks/context-hooks';
export { ContextBridge } from '@react/context-bridge';
export { PluginUiRegistrar } from '@react/plugin-ui-registrar';
export * from '@react/contracts.generated';
export { RenderableContentTransformerRegistry } from '@react/renderable-content-transformer-registry';
// NOTE: `export * from 'lucide-react'` was removed here on purpose. Eagerly
// re-exporting the whole barrel pulled all ~5,730 icons (~171KB gz) into every
// downstream bundle that imports anything from @fromcode119/react — including the
// storefront, which renders a handful of icons. Icons are now resolved lazily:
//   - runtime plugin/theme bundles → `window.Lucide[name]` (LucideNamespaceProxy)
//     and the `lucide-react` import-map entry, both backed by LucideLazyLoader.
//   - framework/admin components → FrameworkIcons.* proxy components.
// Each icon's implementation loads on first render via lucide-react's per-icon
// dynamic-import table; only the name index is eager. No consumer imports a bare
// Lucide icon name from '@fromcode119/react' (verified), so nothing static breaks.
export { Slot } from '@react/slot';
export { PluginWidgetHost } from '@react/widgets/plugin-widget-host';
export { PluginWidgetFrame } from '@react/widgets/plugin-widget-frame';
export { AccountShell } from '@react/account-shell';
// The four route-level shells are Suspense BOUNDARIES; each implementation module registers itself as the
// boundary's default when evaluated. They are exported so this package's module graph evaluates them —
// the server render (built package) then emits the real shell inside the same boundary the browser has.
export { AccountShellImplementation } from '@react/account/account-shell-implementation';
export { ShellImplementation } from '@react/shell-implementation';
export { ShellBoundary } from '@react/view/shell-boundary';
export { Platform } from '@fromcode119/react-class-components';
export { AccountShellDefault } from '@react/account/account-shell-default';
export { OpenFeatures } from '@react/features/open-features';
export { FeatureGate } from '@react/features/feature-gate';
export { VisitorConsent } from '@react/features/visitor-consent';
export { AccountSectionRegistry } from '@react/account/account-section-registry';
export { AccountSection } from '@react/account/account-section';
export { AccountSectionIcons } from '@react/account/account-section-icons';
export { AccountShellSkeleton } from '@react/account/account-shell-skeleton';
export { AccountShellPlaceholder } from '@react/account/account-shell-placeholder';
export { DateField } from '@react/controls/date-field';
export { SelectField } from '@react/controls/select-field';
export { AccountClass } from '@react/account/account-class';
export { AccountTranslations } from '@react/account/account-translations';
export { AccountSummaryStore } from '@react/account/account-summary-store';
export { AccountSectionVisibility } from '@react/account/account-section-visibility';
export { AccountSummaryLoader } from '@react/account/account-summary-loader';
// The token-authenticated email-preferences surface. Exported because a THEME renders it: `/unsubscribe`
// resolves a themed content page, and the theme's layout renders this panel for that page's slug — the same
// way it renders AccountShell for `/account`. Without the export the theme cannot reach it and the route
// falls back to a chrome-less framework page.
export { TokenEmailPreferencesPanel } from '@react/account/token-email-preferences-panel.client';
export { TokenEmailPreferencesPanelImplementation } from '@react/account/token-email-preferences-panel-implementation.client';
export { AuthShell } from '@react/auth/auth-shell';
export { AuthShellImplementation } from '@react/auth/auth-shell-implementation';
// The "Continue with …" buttons on their own, for a page that offers an account outside the sign-in form.
export { AuthSocialSignIn } from '@react/auth/auth-social-sign-in';
export { AuthVerifyForm } from '@react/auth/auth-verify-form';
// The page a share link opens: the boundary, and the panel that registers itself as its implementation.
export { FileShareShell } from '@react/files/file-share-shell.client';
export { FileSharePanel } from '@react/files/file-share-panel.client';
// Evaluated for its registration: the framework's own page designs (`auth.*`, `account.*`, `files.share`).
export { FrameworkPageDesigns } from '@react/view/framework-page-designs';
export { Override } from '@react/view/override.client';
export { PluginMountErrorBoundary } from '@react/view/plugin-mount-error-boundary';
export { NotFoundBody } from '@react/view/not-found-body';
export { PluginUsageTracker } from '@react/plugin-usage-tracker';
export { RecordsHub } from '@react/records-hub';
export { RecordsHubImplementation } from '@react/records-hub-implementation';
export { RootFramework } from '@react/root-framework';
export { SystemShortcodes } from '@react/system-shortcodes';
export { CollectionQueryUtils } from '@react/collection-queries';
export { BrowserLocalization } from '@react/browser-localization';
export { AsyncDataController } from '@react/async-data-controller';
export { DebouncedSearchController } from '@react/debounced-search-controller';
// Fail-closed lookup of admin components from the runtime registry, so a plugin/theme never
// has to name the admin package (which the SDK boundary forbids).
export { AdminComponentRegistry } from '@react/admin-component-registry';
export { LazyComponentLoaderService } from '@react/lazy-component-loader-service';
export { LazyLoadClass } from '@react/lazy-load-class';
export { PageStyleContext } from '@react/page-style-context';
export { PageStyleProvider } from '@react/page-style-provider';
// The theme runtime every theme builds on: the hook boundary, the component base, the layout shell. Themes
// used to copy these files; they are the platform's contract, so they live here once.
export { ThemeRuntimeContext } from '@react/theme-runtime/theme-runtime-context';
export { ThemeComponent } from '@react/theme-runtime/theme-component';
export { ThemeProvider } from '@react/theme-runtime/theme-provider';
export { ThemeLayoutShell } from '@react/theme-runtime/theme-layout-shell';
export { AuthWords } from '@react/auth/auth-words';
export { ThemeEditorSession } from '@react/theme-runtime/theme-editor-session';
export { NullPluginsFacade } from '@react/theme-runtime/null-plugins-facade';
// Class-consumable contexts (for hook-free framework/admin components via `static contextType`).
export { PluginContextRegistry } from '@react/plugin-context';
export { SettingsContext } from '@react/context/settings-context';
export { TranslationContext } from '@react/context/translation-context';
export { CollectionsContext } from '@react/context/collections-context';
export { MenuContext } from '@react/context/menu-context';
export { PluginStateContext } from '@react/context/plugin-state-context';
// `Slot` and `Override` read these two directly rather than the plugin context, so anything rendering a
// plugin surface OUTSIDE the provider tree — the server pre-render of a page — has to supply them itself.
export { SlotsContext } from '@react/context/slots-context';
export { OverridesContext } from '@react/context/overrides-context';
export { FrontendI18nService } from '@react/context/frontend-i18n-service';
export { FrameworkTranslations } from '@react/i18n/framework-translations';
export { PageStyleHooks } from '@react/page-style-hooks';
export { ThemeOverrideRegistrar } from '@react/theme-override-registrar';
// Plugin OOP runtime: hook-free plugin UI components via `static contextType`.
export { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';
export { PluginNavigation } from '@react/plugin-navigation';
export { PluginRuntimeProvider } from '@react/view/plugin-runtime-provider.client';
export { PluginComponent } from '@react/view/plugin-component.client';
export { StorefrontNoticeBar } from '@react/storefront-notice/storefront-notice-bar';
export { PluginDefaultStyle } from '@react/view/plugin-default-style';
export { PluginRuntimeValue } from '@react/plugin-runtime-value';

// reactor's OOP surface, re-exported so plugins/themes reach it through the SDK boundary.
export { Reactor, PureReactor, Provider, Bridge, Enum, Context, ReactPrimitives, prop, state, bound, watch, ref } from '@fromcode119/react-class-components';
// THIS browser's push notifications for one surface of the site — the console and the account use it.
export { PushDevice } from '@react/push/push-device';
