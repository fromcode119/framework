/** What the sign-up form does with an extra profile field (the `signup_*_field` site settings). */
export class SignupFieldMode {
  static readonly OFF = 'off';
  static readonly OPTIONAL = 'optional';
  static readonly REQUIRED = 'required';

  /** The stored value of the setting; anything else, or nothing, is off. */
  static of(value: unknown): string {
    const mode = String(value ?? '').trim();
    return mode === SignupFieldMode.OPTIONAL || mode === SignupFieldMode.REQUIRED ? mode : SignupFieldMode.OFF;
  }
}
