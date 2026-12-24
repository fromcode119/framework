import { ReactNode } from 'react';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { DateTimePicker } from '@/components/ui/date-time-picker/view/index.client';
import { DateTimePickerGranularity } from '@/components/ui/date-time-picker/enums/date-time-picker-granularity.enum';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** Dates picked one at a time: each stands as a chip until it is taken off. */
export class SiteDaysOffField extends PureReactor {
  @prop declare days: string[];
  @prop declare onChange: (days: string[]) => void;

  @bound private onPick(day: string | null): void {
    if (day) this.onChange([...new Set([...this.days, day.slice(0, 10)])].sort());
  }

  private static label(day: string): string {
    return new Date(`${day}T12:00:00`).toLocaleDateString(document.documentElement.lang || undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  }

  render(): ReactNode {
    return (
      <div className="grid gap-1 sm:max-w-xs">
        <span className="fc-sites__text">{AdminI18n.t('sites.signupDaysOff')}</span>
        <DateTimePicker value="" onChange={this.onPick} granularity={DateTimePickerGranularity.DATE} placeholder={AdminI18n.t('sites.signupDaysOffAdd')} />
        {this.days.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {this.days.map((day) => (
              <span key={day} className="fc-chip fc-chip--removable">
                <span>{SiteDaysOffField.label(day)}</span>
                <button type="button" className="fc-chip__remove" aria-label={AdminI18n.t('sites.signupDaysOffRemove', { day: SiteDaysOffField.label(day) })} onClick={() => this.onChange(this.days.filter((kept) => kept !== day))}><FrameworkIcons.Close size={10} strokeWidth={3} /></button>
              </span>
            ))}
          </div>
        ) : null}
        <p className="fc-site-form__hint">{AdminI18n.t('sites.signupDaysOffHint')}</p>
      </div>
    );
  }
}
