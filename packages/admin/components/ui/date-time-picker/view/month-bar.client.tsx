import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { DateTimePickerConstants } from '@/components/ui/date-time-picker/constants/date-time-picker.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** A calendar's head: the month on show, one step back and forward, and the way to a distant month. */
export class DateTimePickerMonthBar extends PureReactor {
  @prop declare visibleMonth: Date;
  @prop declare isJumpViewOpen: boolean;
  @prop declare onShiftMonth: (offset: number) => void;
  @prop declare onToggleJumpView: () => void;

  render(): ReactNode {
    const { visibleMonth, isJumpViewOpen, onShiftMonth, onToggleJumpView } = this;
    return (
      <div className="fc-cal__bar">
        <button type="button" onClick={() => onShiftMonth(-1)} className="fc-cal__nav" aria-label={AdminI18n.t('ui.date.previousMonth')}>
          <FrameworkIcons.Left size={14} />
        </button>
        <button type="button" onClick={onToggleJumpView} className="fc-cal__title" aria-label={AdminI18n.t('ui.date.chooseMonth')}>
          <span>{DateTimePickerConstants.monthLabels()[visibleMonth.getMonth()]} {visibleMonth.getFullYear()}</span>
          <FrameworkIcons.ChevronDown size={13} className={`transition-transform duration-150 ${isJumpViewOpen ? 'rotate-180' : ''}`} />
        </button>
        <button type="button" onClick={() => onShiftMonth(1)} className="fc-cal__nav" aria-label={AdminI18n.t('ui.date.nextMonth')}>
          <FrameworkIcons.Right size={14} />
        </button>
      </div>
    );
  }
}
