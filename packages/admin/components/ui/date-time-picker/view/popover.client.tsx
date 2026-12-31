import { Ref } from '@fromcode119/react-class-components';
import { TimePart } from '@/components/ui/date-time-picker/enums/time-part.enum';
import { ThemeMode } from '@fromcode119/core/client';
import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { DayPicker } from 'react-day-picker';
import { RootFramework } from '@fromcode119/react';
import { DateTimePickerConstants } from '@/components/ui/date-time-picker/constants/date-time-picker.constants';
import { DateTimePickerDayClassNames } from '@/components/ui/date-time-picker/day-classnames';
import { DateTimePickerMonthBar } from '@/components/ui/date-time-picker/view/month-bar.client';
import { DateTimePickerJumpView } from '@/components/ui/date-time-picker/view/jump-view.client';
import { DateTimePickerFooter } from '@/components/ui/date-time-picker/view/footer.client';
import { IDateTimePickerCoords } from '@/components/ui/date-time-picker/interfaces/date-time-picker-coords.interface';

export class DateTimePickerPopover extends PureReactor {
  @prop declare theme: ThemeMode;
  @prop declare showTime: boolean;
  @prop declare timezone: string;
  @prop declare coords: IDateTimePickerCoords;
  @prop declare visibleMonth: Date;
  @prop declare isJumpViewOpen: boolean;
  @prop declare zonedParts: any;
  @prop declare pickerDate?: Date;
  @prop declare popoverRef: Ref<HTMLDivElement>;
  @prop declare onShiftMonth: (offset: number) => void;
  @prop declare onToggleJumpView: () => void;
  @prop declare onShiftYear: (offset: number) => void;
  @prop declare onJumpMonthSelect: (monthIndex: number) => void;
  @prop declare onSelect: (date: Date | undefined) => void;
  @prop declare onVisibleMonthChange: (next: Date) => void;
  @prop declare onTimeChange: (type: TimePart, val: string) => void;
  @prop declare onQuickAction: (dayOffset: number) => void;
  @prop declare onClear: () => void;
  @prop declare onClose: () => void;

  render(): ReactNode {
    const {
      theme, showTime, timezone, coords, visibleMonth, isJumpViewOpen,
      zonedParts, pickerDate, popoverRef,
      onShiftMonth, onToggleJumpView, onShiftYear, onJumpMonthSelect,
      onSelect, onVisibleMonthChange, onTimeChange, onQuickAction, onClear, onClose,
    } = this;

    return (
        <RootFramework>
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: 'min(340px, calc(100vw - 32px))',
              maxWidth: 'calc(100vw - 32px)',
              // The popover is 869px tall at full chrome while `computeCoords` assumed 460, so on any
              // laptop viewport the quick-actions row rendered BELOW the fold with no way to reach it.
              // Clamping to the viewport and scrolling internally makes that unreachable-state impossible
              // regardless of what the content grows into later — the height estimate can be wrong again
              // without the control becoming unusable.
              maxHeight: 'calc(100vh - 24px)',
              overflowY: 'auto', overflowX: 'hidden',
              zIndex: 9999
            }}
            // The sheet every menu in this console opens in, not a blurred pane of its own.
            className="fc-menu-sheet p-2"
          >
            <DateTimePickerMonthBar visibleMonth={visibleMonth} isJumpViewOpen={isJumpViewOpen} onShiftMonth={onShiftMonth} onToggleJumpView={onToggleJumpView} />
            {isJumpViewOpen ? (
              <DateTimePickerJumpView
                theme={theme}
                visibleMonth={visibleMonth}
                onShiftYear={onShiftYear}
                onJumpMonthSelect={onJumpMonthSelect}
              />
            ) : (
              <DayPicker
                mode="single"
                selected={pickerDate}
                onSelect={onSelect}
                month={visibleMonth}
                onMonthChange={onVisibleMonthChange}
                showOutsideDays={false}
                weekStartsOn={DateTimePickerConstants.firstWeekday()}
                className={`${theme === ThemeMode.DARK ? 'rdp-dark' : ''}`}
                classNames={DateTimePickerDayClassNames.build(theme)}
                formatters={{ formatWeekdayName: (weekday: Date) => DateTimePickerConstants.weekdayLabel(weekday) }}
              />
            )}

            <DateTimePickerFooter
              theme={theme}
              showTime={showTime}
              timezone={timezone}
              zonedParts={zonedParts}
              onTimeChange={onTimeChange}
              onQuickAction={onQuickAction}
              onClear={onClear}
              onClose={onClose}
            />
          </div>
        </RootFramework>
    );
  }
}
