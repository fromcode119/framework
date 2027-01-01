import { ClientRuntimeConstants } from '@core/constants/client-runtime.constants';

export class RuntimeConstants {
  static readonly CLIENT_TYPES = ClientRuntimeConstants.CLIENT_TYPES;
  static readonly ADMIN_UI = ClientRuntimeConstants.ADMIN_UI;
  static readonly FRONTEND = ClientRuntimeConstants.FRONTEND;

  /**
   * Framework-owned UI slot names. These belong to the FRAMEWORK, not any plugin — kept here so neither
   * the plugin-UI entry template nor a consuming plugin ever inlines a foreign plugin's slug.
   */
  static readonly SLOTS = {
    /** The framework's block-definition registry. Components flagged `static block = true` register their
     *  `definition` here; the block editor (and any block host) reads it. Replaces the legacy,
     *  plugin-named slot — the block registry is framework-owned, so its slot carries a framework name. */
    BLOCK_DEFINITIONS: 'fromcode.blocks',
  } as const;

  static readonly MODULE_NAMES = {
    ADMIN: '@fromcode119/admin',
    ADMIN_COMPONENTS: '@fromcode119/admin/components',
  } as const;

  /**
   * All SDK utility class names that must always be available in the plugin sandbox.
   * Plugin code should use these classes (e.g. CoercionUtils.toNumber) instead of
   * deprecated bare function aliases (e.g. coerceNumber).
   */
  static readonly SDK_UTIL_CLASS_NAMES = [
    'CoercionUtils',
    'StringUtils',
    'NumberUtils',
    'FormatUtils',
    'LocalizationUtils',
    'PaginationUtils',
    'CollectionUtils',
    'HookEventUtils',
    'ApiVersionUtils',
    'RouteUtils',
    'PublicAssetUrlUtils',
    'UrlUtils',
  ] as const;

  /**
   * Modules always provided by the client-side runtime (hardcoded data: URLs in buildStaticImports).
   * The server must NOT include bridge source for these — it is never used and wastes bandwidth.
   */
  static readonly CLIENT_HANDLED_MODULES = new Set([
    'react',
    'react-dom',
    'react-dom/client',
    'react-jsx',
    'react/jsx-runtime',
    'react/jsx-dev-runtime',
    'lucide-react',
    '@fromcode119/react',
    '@fromcode119/sdk',
    '@fromcode119/sdk/react',
    '@fromcode119/sdk/admin',
    '@fromcode119/admin',
    '@fromcode119/admin/components',
  ]);

  static readonly ADMIN_RUNTIME_EXPORT_KEYS = [
    'MediaPicker', 'Button', 'Input', 'TextArea', 'Select', 'TagField', 'Loader', 'Spinner', 'Switch', 'NumberStepper',
    'Card', 'EmptyState', 'Badge', 'MenuAction', 'StateBadge', 'CopyValue', 'Kbd', 'PartsLine', 'RecordSummaryRow', 'QrCode', 'ScanDialog', 'LabelSheet', 'Dialog', 'Tabs', 'SearchField', 'Alert', 'StatePage', 'PageBar', 'CodeBlock', 'Columns', 'ProgressBar', 'ScreenshotGallery', 'Tile', 'Heading', 'Text', 'Label', 'Hint', 'IconBadge', 'InlineTip', 'Popover', 'AffixInput', 'OtpInput', 'ListShell', 'ListShellHead', 'ListCard', 'ListRow', 'DropArea', 'FileList', 'FileListRow', 'DropdownItemVariant', 'LimitField', 'FieldLanguage', 'ItemList', 'ItemHead', 'PictureField', 'LinkField', 'ProgressTabs', 'RadioGroup', 'Skeleton', 'Tooltip', 'Avatar', 'Divider', 'CommandPalette', 'CommandBar', 'CommandBarCommand', 'ConfirmDialog', 'EditSheet', 'EditSheetUnsaved', 'EditSheetSavesWith', 'FocusModal', 'PromptDialog', 'DateTimePicker', 'PeriodField', 'PeriodSelection', 'ValueTimeline', 'ValueTimelineState', 'StatusCard', 'StatusTone', 'ColorPicker',
    // These are DOMAIN-AGNOSTIC controls only. Money/currency editors were removed rather than listed
    // here: the framework has no business domain, so it cannot know what a valid currency is, and the
    // pair that used to live here proved it by shipping a hardcoded currency list nothing configured.
    // A domain control belongs to the plugin that owns the domain, which registers its own component
    // and is selected by name through a field's `admin.component`.
    'CodeEditor', 'VisualMenuField', 'RepeatRow', 'RepeatRowGrip', 'RepeatRowAdd', 'RepeatRowRemove', 'BarList', 'ValueRow', 'Crumbs',
    'ChatFrame', 'ChatThreadList', 'ChatMessage', 'ChatText', 'ChatComposer', 'ChatSuggestions', 'ChangeCard', 'PagePane',
    'Icon', 'ThemeContext', 'ThemeProvider',
    'PluginPageHeader', 'PluginOverviewCard', 'PluginStatsList',
    'PluginChartCard', 'PluginEmptyState', 'PageHeading', 'StatCard', 'DataTable',
    'AdminServices', 'SectionCard', 'DayRangeToggle', 'DashboardWidgetCard',
    // Everything else `@fromcode119/admin/components` exports. On a public page this module is a stand-in
    // that declares ONLY the names listed here, so a storefront bundle importing a name missing from this
    // list fails to load as a whole ("does not provide an export named 'ColorField'"). A test in the admin
    // compares this list with that barrel.
    'Checkbox', 'ColorField', 'FileDropzone', 'LocalizedField', 'FieldRenderer', 'Column',
    'FieldSize', 'ButtonVariant', 'BadgeVariant', 'DateTimePickerGranularity', 'TimeOfDayUtils', 'ThemeMode', 'AdminSlug',
    'AdminPanel', 'AdminFactGrid', 'LinkedRecords', 'CompactPageHeader', 'PluginTrendChart',
    'AuthHooks', 'AuthProvider', 'AuthStore', 'ThemeHooks',
    'NotificationContextStore', 'NotificationHooks', 'NotificationProvider',
    'AdminComponent', 'AdminComponentKeys', 'AdminComponentRegistry', 'AdminPageKeys', 'AdminPageRegistry',
    'AdminAppearanceRegistry', 'AdminShellRegistry', 'AppearanceSurfacePolicy',
  ] as const;
}
