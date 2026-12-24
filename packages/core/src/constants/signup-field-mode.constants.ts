/** What the sign-up form does with an extra profile field (the `signup_*_field` site settings). */
export class SignupFieldMode {
  static readonly OFF = 'off';
  static readonly OPTIONAL = 'optional';
  static readonly REQUIRED = 'required';

  /** Where the platform keeps what a sign-up gave until that account's email is verified. */
  static pendingKey(userId: unknown): string {
    return `signup_profile_pending:${String(userId)}`;
  }

  /** The stored value of the setting; anything else, or nothing, is off. */
  static of(value: unknown): string {
    const mode = String(value ?? '').trim();
    return mode === SignupFieldMode.OPTIONAL || mode === SignupFieldMode.REQUIRED ? mode : SignupFieldMode.OFF;
  }
}
