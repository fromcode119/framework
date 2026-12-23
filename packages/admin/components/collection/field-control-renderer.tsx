import { ThemeMode } from '@fromcode119/core/client';
import { ReactNode } from 'react';

import { PureReactor, prop } from '@fromcode119/react-class-components';

import { BooleanToggleField } from '@/components/ui/view/boolean-toggle-field.client';
import { DateTimePicker } from '@/components/ui/date-time-picker/view/index.client';
import { ColorField } from '@/components/ui/view/color-field.client';
import { CodeEditor } from '@/components/ui/view/code-editor.client';
import { LocalizedTextField } from '@/components/collection/fields/view/localized-text-field.client';
import { ArrayField } from '@/components/ui/view/array-field.client';

import { TagFieldLocal } from '@/components/collection/view/tag-field-local.client';
import { RelationshipSelectLocal } from '@/components/collection/view/relationship-select-local.client';
import { MediaRelationField } from '@/components/collection/view/media-relation-field.client';
import { FieldRendererUtils } from '@/components/collection/field-renderer-utils';
import { FieldRowListService } from '@/components/collection/field-row-list-service';
import { PermalinkField } from '@/components/ui/view/permalink-field.client';
import { FieldCustomComponent } from '@/components/collection/field-custom-component';
import { FieldSelectControl } from '@/components/collection/field-select-control';
import { ReadOnlyFieldValue } from '@/components/collection/view/read-only-field-value.client';
import { FieldTextInput } from '@/components/collection/field-text-input';
import { FieldTextualControl } from '@/components/collection/field-textual-control';
import { TextualFieldKind } from '@/components/collection/enums/textual-field-kind.enum';
import { ICollectionField } from '@/components/collection/interfaces/collection-field.interface';

export class FieldControlRenderer extends PureReactor {
  @prop declare field: ICollectionField;
  @prop declare currentValue: any;
  @prop declare resolvedCurrentText: string;
  @prop declare updateValue: (value: any) => void;
  /** Forwarded to read-only controls, which show it in their lock bar. */
  @prop declare resolvedFieldDescription?: string;
  @prop declare wrapWithReadOnlyOverride: (node: ReactNode, roundedClass?: string) => ReactNode;
  /** Handed to CUSTOM components so a control that merges several read-only fields can offer the
   *  same deliberate unlock the built-in ones do, instead of silently dropping the capability. */
  @prop declare onRequestReadOnlyOverride: (target: { name: string; label: string }) => void;
  @prop declare readOnlyOverrideGranted: boolean;
  @prop declare theme: ThemeMode;
  @prop declare collectionSlug: string;
  @prop declare pluginSettings?: Record<string, any>;
  @prop declare globalSettings?: Record<string, any>;
  @prop declare fieldComponents: Record<string, any>;
  @prop declare isFieldReadOnly: boolean;
  @prop declare isNew: boolean;
  @prop declare errors?: string[];
  @prop declare label: string;
  @prop declare slugWarning?: string | null;
  @prop declare slugManuallyEdited?: boolean;
  @prop declare isLocalizedField: boolean;
  @prop declare shouldInlineLocaleSwitcher: boolean;
  @prop declare localeSwitcher: () => ReactNode;
  @prop declare record?: Record<string, any>;
  @prop declare onPatch?: (partial: Record<string, any>) => void;

  render(): ReactNode {
    const {
      field,
      currentValue,
      resolvedCurrentText,
      updateValue,
      wrapWithReadOnlyOverride,
      resolvedFieldDescription,
      onRequestReadOnlyOverride,
      readOnlyOverrideGranted,
      theme,
      collectionSlug,
      pluginSettings,
      globalSettings,
      fieldComponents,
      isFieldReadOnly,
      isNew,
      errors,
      label,
      slugWarning,
      slugManuallyEdited,
      isLocalizedField,
      shouldInlineLocaleSwitcher,
      localeSwitcher,
      record,
      onPatch
    } = this;
    return (
      <>
      {/* A registered custom component wins over every built-in control (incl. the media
          relationship picker) — except the names below, which are aliases for built-ins
          handled by their own branches further down. */}
      {field.admin?.component &&
        field.admin?.component !== 'ColorPicker' && field.admin?.component !== 'ColorField' &&
        field.admin?.component !== 'CodeEditor' && field.admin?.component !== 'LocalizedText' &&
        field.admin?.component !== 'LocalizedTextarea' && field.admin?.component !== 'TagField' &&
        field.admin?.component !== 'Tags' ? (
        <FieldCustomComponent
          field={field}
          currentValue={currentValue}
          updateValue={updateValue}
          theme={theme}
          collectionSlug={collectionSlug}
          pluginSettings={pluginSettings}
          globalSettings={globalSettings}
          fieldComponents={fieldComponents}
          isFieldReadOnly={isFieldReadOnly}
          record={record}
          onPatch={onPatch}
          onRequestReadOnlyOverride={onRequestReadOnlyOverride}
          readOnlyOverrideGranted={readOnlyOverrideGranted}
          wrapWithReadOnlyOverride={wrapWithReadOnlyOverride}
        />
      ) : (field.type === 'relationship' || field.type === 'upload') && field.relationTo === 'media' ? (
        // An `upload` field names a file in the media library just as a media relationship does, so it gets the same picker.
        wrapWithReadOnlyOverride(
          <MediaRelationField value={currentValue} onChange={updateValue} theme={theme} hasMany={Boolean(field.hasMany)} accept={field.admin?.accept} />
        )
      ) : field.type === 'relationship' &&
        field.admin?.component !== 'TagField' &&
        field.admin?.component !== 'Tags' &&
        !field.hasMany ? (
        wrapWithReadOnlyOverride(
          <RelationshipSelectLocal
            field={field}
            value={currentValue}
            onChange={updateValue}
            themeMode={theme}
            onPatch={onPatch || (() => {})}
            disabled={isFieldReadOnly}
          />
        )
      ) : field.type === 'relationship' || field.admin?.component === 'TagField' || field.admin?.component === 'Tags' ? (
        wrapWithReadOnlyOverride(
          <TagFieldLocal
            field={field}
            value={currentValue}
            onChange={updateValue}
            themeMode={theme}
            collectionSlug={collectionSlug}
          />
        )
      ) : (field.type === 'textarea' || field.type === 'richText') ? (
        <FieldTextualControl
          resolvedFieldDescription={resolvedFieldDescription}
          kind={TextualFieldKind.TEXTAREA}
          field={field}
          currentValue={currentValue}
          resolvedCurrentText={resolvedCurrentText}
          updateValue={updateValue}
          isFieldReadOnly={isFieldReadOnly}
          errors={errors}
          label={label}
          isLocalizedField={isLocalizedField}
          shouldInlineLocaleSwitcher={shouldInlineLocaleSwitcher}
          localeSwitcher={localeSwitcher}
          wrapWithReadOnlyOverride={wrapWithReadOnlyOverride}
        />
      ) : field.type === 'json' && !FieldRowListService.isRowList(field) ? (
        <FieldTextualControl
          resolvedFieldDescription={resolvedFieldDescription}
          kind={TextualFieldKind.JSON}
          field={field}
          currentValue={currentValue}
          resolvedCurrentText={resolvedCurrentText}
          updateValue={updateValue}
          isFieldReadOnly={isFieldReadOnly}
          errors={errors}
          label={label}
          isLocalizedField={isLocalizedField}
          shouldInlineLocaleSwitcher={shouldInlineLocaleSwitcher}
          localeSwitcher={localeSwitcher}
          wrapWithReadOnlyOverride={wrapWithReadOnlyOverride}
        />
      ) : field.type === 'array' || FieldRowListService.isRowList(field) ? (
        /* Declared sub-fields mean rows, json or array alike — see FieldRowListService. */
        wrapWithReadOnlyOverride(
          <ArrayField
            field={field}
            value={FieldRowListService.rowsOf(currentValue)}
            onChange={updateValue}
            theme={theme}
            collectionSlug={collectionSlug}
            pluginSettings={pluginSettings}
          globalSettings={globalSettings}
            fieldComponents={fieldComponents}
          />
        )
      ) : field.type === 'password' || (field.name === 'password' && isNew) ? (
        <FieldTextualControl
          resolvedFieldDescription={resolvedFieldDescription}
          kind={TextualFieldKind.PASSWORD}
          field={field}
          currentValue={currentValue}
          resolvedCurrentText={resolvedCurrentText}
          updateValue={updateValue}
          isFieldReadOnly={isFieldReadOnly}
          errors={errors}
          label={label}
          isLocalizedField={isLocalizedField}
          shouldInlineLocaleSwitcher={shouldInlineLocaleSwitcher}
          localeSwitcher={localeSwitcher}
          wrapWithReadOnlyOverride={wrapWithReadOnlyOverride}
        />
      ) : (isFieldReadOnly && ['select', 'boolean', 'checkbox', 'date', 'datetime'].includes(String(field.type))) ? (
        /* A read-only select, toggle or date is shown as its VALUE, like every other locked field.
           These fell through to their own disabled controls: a toggle the operator cannot flip still
           looks flippable, and a disabled date picker still looks like a picker. The value is rendered
           through the option LABEL or the formatted date, never the raw stored code. */
        <ReadOnlyFieldValue
          provenance={resolvedFieldDescription}
          value={ReadOnlyFieldValue.describe(field, currentValue)}
        />
      ) : field.type === 'select' ? (
        <FieldSelectControl
          field={field}
          currentValue={currentValue}
          updateValue={updateValue}
          theme={theme}
          isFieldReadOnly={isFieldReadOnly}
          wrapWithReadOnlyOverride={wrapWithReadOnlyOverride}
        />
      ) : (field.type === 'boolean' || field.type === 'checkbox') ? (
        wrapWithReadOnlyOverride(
          <BooleanToggleField
            checked={FieldRendererUtils.toBooleanValue(currentValue, field.defaultValue)}
            onChange={(checked) => updateValue(checked)}
            disabled={isFieldReadOnly}
            theme={theme}
          />
        )
      ) : (field.type === 'date' || field.type === 'datetime') ? (
        wrapWithReadOnlyOverride(
          <DateTimePicker
            value={currentValue}
            onChange={updateValue}
            showTime={field.type === 'datetime'}
            disabled={isFieldReadOnly}
            error={errors?.[0]}
          />
        )
      ) : (field.type === 'color' || field.admin?.component === 'ColorPicker' || field.admin?.component === 'ColorField') ? (
        wrapWithReadOnlyOverride(
          <ColorField
            value={currentValue}
            onChange={updateValue}
            disabled={isFieldReadOnly}
            field={field}
          />
        )
      ) : (field.admin?.component === 'LocalizedText' || field.admin?.component === 'LocalizedTextarea') ? (
        wrapWithReadOnlyOverride(
          <LocalizedTextField
            value={currentValue}
            onChange={updateValue}
            disabled={isFieldReadOnly}
            multiline={field.admin?.component === 'LocalizedTextarea'}
            field={field}
          />
        )
      ) : (field.type === 'code' || field.admin?.component === 'CodeEditor') ? (
        wrapWithReadOnlyOverride(
          <CodeEditor
            value={currentValue}
            onChange={updateValue}
            language={field.admin?.language || 'javascript'}
            disabled={isFieldReadOnly}
          />
        )
      ) : field.type === 'permalink' ? (
        wrapWithReadOnlyOverride(
          <PermalinkField
            value={currentValue}
            onChange={updateValue}
            theme={theme}
            disabled={isFieldReadOnly}
          />
        )
      ) : (
        <FieldTextInput
          resolvedFieldDescription={resolvedFieldDescription}
          field={field}
          currentValue={currentValue}
          resolvedCurrentText={resolvedCurrentText}
          updateValue={updateValue}
          isFieldReadOnly={isFieldReadOnly}
          isNew={isNew}
          errors={errors}
          label={label}
          slugWarning={slugWarning}
          slugManuallyEdited={slugManuallyEdited}
          isLocalizedField={isLocalizedField}
          shouldInlineLocaleSwitcher={shouldInlineLocaleSwitcher}
          localeSwitcher={localeSwitcher}
          wrapWithReadOnlyOverride={wrapWithReadOnlyOverride}
        />
        )}
      </>
    );
  }
}
