import { CSSProperties } from 'react';

/** What {@link SelectField} is given: the choices, the chosen one, and how the field looks. */
export interface ISelectFieldProps {
  id?: string;
  /** Names the field for a screen reader; the visible label sits outside this component. */
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  /** Shown while nothing is chosen. */
  placeholder?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  /** Classes and inline look of the field itself, so it matches the inputs around it. */
  className?: string;
  style?: CSSProperties;
}
