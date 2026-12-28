/** What a sign-up accepts as a phone number: written the way people write one, with 6 to 15 digits. */
export class SignupPhone {
  static isValid(value: string): boolean {
    const digits = value.replace(/\D/g, '').length;
    return value.length <= 32 && /^\+?[\d\s().-]+$/.test(value) && digits >= 6 && digits <= 15;
  }
}
