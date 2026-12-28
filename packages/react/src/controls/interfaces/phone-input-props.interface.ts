/** A phone number with its country's code beside it, without its label. */
export interface IPhoneInputProps {
  id: string;
  name?: string;
  /** The number as stored, with or without a country code. */
  value: string;
  /** The classes of the inputs around it. */
  inputClass: string;
  invalid?: boolean;
  /** The number with its country code (`+359881234567`), '' for none. */
  onChange: (value: string) => void;
}
