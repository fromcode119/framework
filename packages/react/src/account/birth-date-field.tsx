import { DateField } from '@react/controls/date-field';

/** The visitor's birth date, which their browser may already know. */
export class AccountBirthDateField extends DateField {
  protected autoComplete(name: string): string {
    return `bday-${name}`;
  }
}
