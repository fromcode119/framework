import { KeyboardEvent, ReactNode } from 'react';
import { Reactor, bound, prop, state } from '@fromcode119/react-class-components';
import { AffixInput } from '@/components/ui/view/affix-input.client';
import { Select } from '@/components/ui/view/select.client';
import { FieldErrorMark } from '@/components/ui/view/field-error-mark.client';
import { EditSheetUnsaved } from '@/components/ui/view/edit-sheet-unsaved';
import { LimitValue } from '@/components/ui/limit-value';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * A limit that may not be there: "No limit", or "Limited" and how many. Nobody has to know which number
 * stands for "none".
 *
 * A schema field asks for it with `admin.component: 'LimitField'`, its unit in `admin.unit` and the value
 * that stands for no limit, when the stored one is not empty, in `admin.noLimitValue`. "Limited" without a
 * number is not a limit yet: nothing changes until one is typed, and an edit sheet's Save asks for it.
 */
export class LimitField extends Reactor {
  /** JSX props — the declared @prop fields, so call sites are type-checked without a <Props> generic. */
  declare props: Pick<LimitField, 'value' | 'onChange' | 'unit' | 'noLimitValue' | 'disabled' | 'label' | 'field'>;

  private static readonly NONE = 'none';
  private static readonly SET = 'set';

  @prop declare value: unknown;
  @prop declare onChange: (value: number | null) => void;
  /** What is counted, after the number: "downloads", "days". */
  @prop declare unit?: string;
  /** What is stored for "No limit"; null when left out. */
  @prop declare noLimitValue?: number | null;
  @prop declare disabled?: boolean;
  /** What is limited, for a screen reader. */
  @prop declare label?: string;
  @prop declare field?: { label?: unknown; admin?: { unit?: string; noLimitValue?: number | null } };

  /** What is in the box while it is not a limit yet; null when the box shows the value itself. */
  @state private draft: string | null = null;
  /** The box was left, or Enter pressed in it, with no limit in it: now it says what is missing. */
  @state private asked: boolean = false;

  private get accessibleLabel(): string {
    return this.label ?? (typeof this.field?.label === 'string' ? this.field.label : '');
  }

  @bound private choose(id: string): void {
    this.asked = false;
    if (id === LimitField.SET) {
      if (LimitValue.of(this.value) === null) this.draft = '';
      return;
    }
    this.draft = null;
    this.onChange(this.noLimitValue ?? this.field?.admin?.noLimitValue ?? null);
  }

  @bound private type(text: string): void {
    const digits = text.replace(/\D/g, '');
    const count = LimitValue.of(digits);
    this.draft = count === null ? digits : null;
    if (count !== null) this.onChange(count);
  }

  @bound private ask(): void {
    this.asked = true;
  }

  @bound private onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter') this.ask();
  }

  render(): ReactNode {
    const name = AdminClass.of('limit');
    const count = LimitValue.of(this.value);
    const limited = this.draft !== null || count !== null;
    const missing = this.draft !== null;
    const unit = this.unit ?? this.field?.admin?.unit;
    const label = this.accessibleLabel;
    const ask = AdminI18n.t('ui.limit.missing');
    const error = missing && this.asked ? ask.charAt(0).toUpperCase() + ask.slice(1) : undefined;
    return (
      <div className={name} role="group" aria-label={label || undefined} {...(missing ? EditSheetUnsaved.mark([label, ask].filter(Boolean).join(': ')) : {})}>
        <Select value={limited ? LimitField.SET : LimitField.NONE} onChange={this.choose} disabled={this.disabled} searchable={false}
          options={[{ value: LimitField.NONE, label: AdminI18n.t('ui.limit.none') }, { value: LimitField.SET, label: AdminI18n.t('ui.limit.set') }]} />
        {limited ? (
          <AffixInput value={this.draft ?? String(count)} onChange={this.type} inputMode="numeric" autoFocus={missing} disabled={this.disabled}
            onBlur={this.ask} onKeyDown={this.onKeyDown} error={error} trailing={error ? <><FieldErrorMark message={error} />{unit}</> : unit} aria-label={[label, unit].filter(Boolean).join(', ') || AdminI18n.t('ui.limit.set')} />
        ) : null}
      </div>
    );
  }
}
