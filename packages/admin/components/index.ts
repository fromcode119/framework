export * from '@/components/media/view/media-picker.client';
export * from '@/components/ui/view/button.client';
export * from '@/components/ui/view/edit-sheet-unsaved';
export * from '@/components/ui/view/edit-sheet-saves-with';
export * from '@/components/ui/view/input.client';
export * from '@/components/ui/view/select.client';
// `Select.options` is typed `IOption[]`; like `Column` below, a caller outside this package could not
// name it and fell back to `Record<string, unknown>[]`.
export * from '@/components/ui/interfaces/option.interface';
export * from '@/components/ui/view/text-area.client';
export * from '@/components/ui/view/localized-field.client';
export * from '@/components/ui/tag-field/view/index.client';
export * from '@/components/ui/view/loader.client';
export * from '@/components/ui/view/spinner.client';
export * from '@/components/ui/view/switch.client';
export * from '@/components/ui/view/checkbox.client';
export * from '@/components/ui/view/file-dropzone.client';
export * from '@/components/ui/view/interfaces/file-dropzone-props.interface';
export * from '@/components/ui/view/page-heading.client';
export * from '@/components/ui/view/compact-page-header.client';
export * from '@/components/ui/view/card.client';
// A plugin's admin screens say "there is nothing here" too, and there is one way to say it.
export * from '@/components/ui/view/empty-state.client';
// The record-screen panel and the read-only fact grid. Both were rebuilt inside individual plugins —
// four different panel headers and three copies of the locked fact surface on ONE order screen —
// because the panels that need them live in different plugins and a plugin may not import another
// plugin's components. They belong here for the same reason the field renderer does.
export * from '@/components/ui/view/admin-panel.client';
export * from '@/components/ui/view/admin-fact-grid.client';
export * from '@/components/ui/interfaces/admin-fact.interface';
export * from '@/components/ui/interfaces/repeat-row-field.interface';
export * from '@/components/ui/view/badge.client';
export * from '@/components/ui/view/menu-action.client';
export * from '@/components/ui/view/state-badge.client';
export * from '@/components/ui/view/copy-value.client';
export * from '@/components/ui/view/kbd.client';
export * from '@/components/ui/view/parts-line.client';
export * from '@/components/ui/view/record-summary-row.client';
export * from '@/components/ui/view/qr-code.client';
export * from '@/components/ui/view/scan-dialog.client';
export * from '@/components/ui/label-sheet';
export * from '@/components/ui/interfaces/label-sheet-layout.interface';
export * from '@/components/ui/interfaces/parts-line-part.interface';
export * from '@/components/ui/view/tabs.client';
export * from '@/components/ui/view/search-field.client';
export * from '@/components/ui/view/alert.client';
export * from '@/components/ui/view/state-page.client';
export * from '@/components/ui/view/page-bar.client';
export * from '@/components/ui/view/code-block.client';
export * from '@/components/ui/view/columns.client';
export * from '@/components/ui/view/progress-bar.client';
export * from '@/components/ui/view/screenshot-gallery.client';
export * from '@/components/ui/view/tile.client';
export * from '@/components/ui/view/heading.client';
export * from '@/components/ui/view/text.client';
export * from '@/components/ui/view/label.client';
export * from '@/components/ui/view/hint.client';
export * from '@/components/ui/view/icon-badge.client';
export * from '@/components/ui/view/inline-tip.client';
export * from '@/components/ui/view/popover.client';
export * from '@/components/ui/view/affix-input.client';
export * from '@/components/ui/view/otp-input.client';
export * from '@/components/ui/view/list-shell.client';
export * from '@/components/ui/view/list-shell-head.client';
export * from '@/components/ui/view/list-card.client';
export * from '@/components/ui/view/list-row.client';
export * from '@/components/ui/view/drop-area.client';
export * from '@/components/ui/view/file-list.client';
// A row of a FileList's menu that removes something says so with this.
export { DropdownItemVariant } from '@/components/ui/enums/dropdown-item-variant.enum';
export * from '@/components/ui/view/file-list-row.client';
export * from '@/components/ui/view/limit-field.client';
export * from '@/components/ui/view/field-language.client';
export * from '@/components/ui/view/item-list.client';
export * from '@/components/ui/view/item-head.client';
export * from '@/components/ui/view/picture-field.client';
export * from '@/components/ui/view/link-field.client';
export * from '@/components/ui/interfaces/item-list-item.interface';
export * from '@/components/ui/interfaces/dropdown-item.interface';
export * from '@/components/ui/interfaces/link-field-target.interface';
export * from '@/components/ui/view/progress-tabs.client';
export * from '@/components/ui/view/radio-group.client';
export * from '@/components/ui/view/skeleton.client';
export * from '@/components/ui/view/tooltip.client';
export * from '@/components/ui/view/avatar.client';
export * from '@/components/ui/view/divider.client';
export * from '@/components/ui/view/command-palette.client';
export * from '@/components/ui/view/command-bar.client';
export * from '@/components/ui/view/command-bar-command.client';
export * from '@/components/ui/view/stat-card.client';
export * from '@/components/ui/view/data-table.client';
// `DataTable.columns` is typed `Column<T>[]`, so a caller outside this package could not name the
// type it must pass and fell back to `unknown[]` — which type-checks nothing and is what let two
// plugin tables declare column lists the table could never accept.
export { Column } from '@/components/ui/column';
export * from '@/components/ui/view/dialog.client';
export * from '@/components/ui/view/confirm-dialog.client';
export * from '@/components/ui/view/prompt-dialog.client';
export * from '@/components/ui/view/edit-sheet.client';
export * from '@/components/ui/view/focus-modal.client';
export * from '@/components/ui/date-time-picker/view/index.client';
export { DateTimePickerGranularity } from '@/components/ui/date-time-picker/enums/date-time-picker-granularity.enum';
// `HH:mm` arithmetic, exposed so a plugin comparing or ordering two picked times uses the SAME
// parsing the picker emits instead of hand-rolling a split(':').
export * from '@/components/ui/period-field/view/index.client';
export { PeriodSelection } from '@/components/ui/period-field/period-selection';
export * from '@/components/ui/view/value-timeline.client';
export * from '@/components/ui/view/status-card.client';
export { StatusTone } from '@/components/ui/enums/status-tone.enum';
export { ValueTimelineState } from '@/components/ui/enums/value-timeline-state.enum';
export { TimeOfDayUtils } from '@/components/ui/date-time-picker/time-of-day-utils';
/** A slug from a title typed in any script, spelled the way a record's own slug field spells it. */
export { AdminSlug } from '@/lib/i18n/admin-slug';
export * from '@/components/ui/view/color-picker.client';
export * from '@/components/ui/view/code-editor.client';
export * from '@/components/ui/view/visual-menu-field.client';
export * from '@/components/ui/view/repeat-row.client';
export * from '@/components/ui/view/repeat-row-grip.client';
export * from '@/components/ui/view/repeat-row-remove.client';
export * from '@/components/ui/view/bar-list.client';
export * from '@/components/ui/view/repeat-row-add.client';
export * from '@/components/ui/view/value-row.client';
/** A conversation on a whole screen, and a change shown before it is made. */
export * from '@/components/ui/view/chat-frame.client';
export * from '@/components/ui/view/chat-thread-list.client';
export * from '@/components/ui/view/interfaces/chat-thread-item.interface';
export * from '@/components/ui/view/chat-message.client';
export * from '@/components/ui/view/chat-text.client';
export * from '@/components/ui/view/chat-composer.client';
export * from '@/components/ui/view/interfaces/chat-file.interface';
export * from '@/components/ui/view/chat-suggestions.client';
export * from '@/components/ui/view/change-card.client';
export * from '@/components/ui/view/interfaces/change-card-row.interface';
export * from '@/components/ui/view/page-pane.client';
export * from '@/components/ui/view/crumbs.client';
export * from '@/components/view/icon.client';
export * from '@/components/view/theme-context.client';
export * from '@/components/view/theme-context-store.client';
export * from '@/components/view/use-theme.client';
export * from '@/components/view/auth-context.client';
export * from '@/components/view/auth-store.client';
export * from '@/components/view/use-auth.client';
export * from '@/components/view/notification-context.client';
export * from '@/components/view/notification-context-store.client';
export * from '@/components/view/use-notification.client';
export * from '@/components/plugin-dashboard';
// The full, schema-driven field renderer (relationship, array, date, media, custom admin.component, …).
// Exposed so appearance shells edit records through the SAME renderer as the default admin instead of a
// limited hand-rolled control set (which silently drops most fields).
// The linked-records card, for a plugin that draws a record on a page of its own.
export * from '@/components/collection/edit/view/linked-records.client';
export * from '@/components/collection/view/field-renderer.client';
export * from '@/components/collection/interfaces/collection-field.interface';
export * from '@/components/collection/interfaces/field-renderer-props.interface';
export * from '@/components/collection/interfaces/field-locale-switcher-props.interface';
export * from '@/components/collection/interfaces/field-renderer-header-props.interface';
export * from '@/components/collection/interfaces/field-control-renderer-props.interface';
export * from '@/components/collection/interfaces/field-custom-component-props.interface';
export * from '@/components/collection/interfaces/field-renderer-footer-props.interface';
export * from '@/components/collection/interfaces/field-select-control-props.interface';
export * from '@/components/collection/interfaces/field-text-input-props.interface';
export * from '@/components/collection/interfaces/field-textual-control-props.interface';
// The platform number stepper + preset color control, exposed so appearance screens use the SAME controls
// as the field renderer (not raw <input type=number> / text) — one look everywhere.
export * from '@/components/ui/number-stepper';
export * from '@/components/ui/view/color-field.client';
// Appearance engine — exposed on the @fromcode119/admin runtime module so externally-loaded
// appearance bundles can import AdminComponent + the registries/keys and register themselves.
// Enums plugin and appearance UI needs in order to pass typed values (size/variant/theme) rather than
// raw strings — a raw string reaches the component as an Enum-typed prop and never matches.
export * from '@/components/ui/enums/field-size.enum';
export * from '@/components/ui/enums/button-variant.enum';
// Badge itself was exported without the enum that types its `variant`, so a plugin could render a Badge
// but not choose how it looked.
export * from '@/components/ui/enums/badge-variant.enum';
export { ThemeMode } from '@fromcode119/core/client';
export * from '@/components/view/admin-component.client';
export * from '@/lib/appearance/admin-component-keys';
export * from '@/lib/appearance/admin-page-keys';
export * from '@/lib/appearance/admin-appearance-registry';
export * from '@/lib/appearance/admin-shell-registry';
export * from '@/lib/appearance/admin-component-registry';
export * from '@/lib/appearance/admin-page-registry';
export * from '@/lib/appearance/interfaces/appearance-shell-props.interface';
/** The navigation entries and the signed-in person a shell's props carry, so an appearance can name their types. */
export * from '@/lib/appearance/interfaces/appearance-nav-item.interface';
export * from '@/lib/appearance/interfaces/appearance-shell-user.interface';
/** What an appearance's own sign-in is given: values, setters and `submit` — never a way to mint a session. */
export * from '@/lib/appearance/interfaces/login-controller.interface';
export * from '@/lib/appearance/interfaces/password-recovery-controller.interface';
/** What an appearance's own record editor is given: the layout, a field renderer bound to the record, save and delete. */
export * from '@/lib/appearance/interfaces/collection-edit-controller.interface';
/** What an appearance's own list screen is given: the collection, where its records open, what the person may do, and the standard list. */
export * from '@/lib/appearance/interfaces/collection-list-controller.interface';
export * from '@/lib/appearance/interfaces/collection-edit-section.interface';
export * from '@/lib/appearance/interfaces/admin-appearance-manifest.interface';
export * from '@/lib/appearance/interfaces/appearance-surfaces.interface';
export * from '@/lib/appearance/appearance-surface-policy';
