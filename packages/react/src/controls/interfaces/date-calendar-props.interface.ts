/** The calendar a date field opens. */
export interface IDateCalendarProps {
  /** The date the field holds, in the stored form; '' for none. */
  value: string;
  locale: string;
  t: (key: string, fallback: string) => string;
  onPick: (iso: string) => void;
  onClose: () => void;
}
