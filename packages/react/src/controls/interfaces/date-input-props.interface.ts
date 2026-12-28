/** A date typed in one box or picked from a calendar, without its label. */
export interface IDateInputProps {
  id: string;
  /** The date to start from, in the stored form; a new one from outside replaces what is typed. */
  value: string;
  /** The classes of the inputs around it. */
  inputClass: string;
  autoComplete?: string;
  invalid?: boolean;
  /** The stored form, '' for none, or null while what is typed is not a real past date. */
  onChange: (value: string | null) => void;
}
