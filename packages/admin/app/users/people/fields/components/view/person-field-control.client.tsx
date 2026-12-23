import { ThemeMode } from '@fromcode119/core/client';
import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { Input } from '@/components/ui/view/input.client';
import { DateTimePicker } from '@/components/ui/date-time-picker/view/index.client';
import { DateTimePickerGranularity } from '@/components/ui/date-time-picker/enums/date-time-picker-granularity.enum';
import { TextArea } from '@/components/ui/view/text-area.client';
import { Select } from '@/components/ui/view/select.client';
import { Checkbox } from '@/components/ui/view/checkbox.client';
import { BooleanToggleField } from '@/components/ui/view/boolean-toggle-field.client';
import { PersonFieldWords } from '@/app/users/people/fields/person-field-words';
import { IPersonFieldDefinition } from '@/app/users/people/fields/interfaces/person-field.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** One person field's control, chosen by its type — the same types an app draws its inputs from. */
export class PersonFieldControl extends PureReactor {
  declare props: Pick<PersonFieldControl, 'field' | 'value' | 'onChange' | 'disabled' | 'theme'>;

  @prop declare field: IPersonFieldDefinition;
  @prop declare value: string | number | boolean | string[] | null;
  @prop declare onChange: (value: string | number | boolean | string[] | null) => void;
  @prop declare disabled?: boolean;
  @prop declare theme?: ThemeMode;

  private text(type: string): ReactNode {
    return <Input type={type} value={this.value == null ? '' : String(this.value)} disabled={this.disabled}
      onChange={(event) => this.onChange(event.target.value)} />;
  }

  /** The console's own picker: a day, a time of day, or a moment (stored as an ISO instant, read in the site's time zone). */
  private picker(granularity: DateTimePickerGranularity): ReactNode {
    return <DateTimePicker value={this.value == null ? '' : String(this.value)} granularity={granularity} disabled={this.disabled}
      onChange={(next: string | null) => this.onChange(next || null)} />;
  }

  private choices(): ReactNode {
    const picked = Array.isArray(this.value) ? this.value : [];
    return (
      <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
        {this.field.options.map((option) => (
          <Checkbox key={option.key} checked={picked.includes(option.key)} disabled={this.disabled}
            label={PersonFieldWords.pick(option.label, option.key)}
            onChange={(checked: boolean) => this.onChange(checked ? [...picked, option.key] : picked.filter((key) => key !== option.key))} />
        ))}
      </div>
    );
  }

  render(): ReactNode {
    const { field, value, theme, disabled } = this;
    switch (field.type) {
      case 'longText':
        return <TextArea value={value == null ? '' : String(value)} disabled={disabled} rows={4} onChange={(event) => this.onChange(event.target.value)} />;
      case 'number': return this.text('number');
      case 'date': return this.picker(DateTimePickerGranularity.DATE);
      case 'time': return this.picker(DateTimePickerGranularity.TIME);
      case 'datetime': return this.picker(DateTimePickerGranularity.DATETIME);
      case 'boolean':
        return <BooleanToggleField checked={value === true} disabled={disabled} theme={theme} onChange={(checked) => this.onChange(checked)} />;
      case 'choice':
        return <Select value={value == null ? '' : String(value)} disabled={disabled} theme={theme} placeholder={AdminI18n.t('users.fields.notSet')}
          options={[{ value: '', label: AdminI18n.t('users.fields.notSet') }, ...field.options.map((option) => ({ value: option.key, label: PersonFieldWords.pick(option.label, option.key) }))]}
          onChange={(next) => this.onChange(next || null)} />;
      case 'choices': return this.choices();
      default: return this.text('text');
    }
  }
}
