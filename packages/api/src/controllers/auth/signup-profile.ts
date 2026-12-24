import { SignupFieldMode, SystemConstants } from '@fromcode119/core';
import { AuthErrorCode } from '@api/controllers/auth/enums/auth-error-code.enum';
import { PeopleSelfService } from '@api/services/people-self-service';

/**
 * The phone number and birth date a site's sign-up asks for. What the site does not ask for is ignored,
 * whatever the request carries; what it asks for is checked before the account exists and then written
 * on the new person's own record.
 */
export class SignupProfile {
  private record: Record<string, string> = {};

  constructor(private readonly db: unknown, private readonly setting: (key: string) => Promise<string | null>, private readonly now: () => Date = () => new Date()) {}

  /** The refusal to answer with, or null when the request is acceptable. */
  async refusal(body: Record<string, unknown> | undefined): Promise<{ error: string; code: string } | null> {
    this.record = {};
    const phoneMode = SignupFieldMode.of(await this.setting(SystemConstants.META_KEY.SIGNUP_PHONE_FIELD));
    const birthMode = SignupFieldMode.of(await this.setting(SystemConstants.META_KEY.SIGNUP_BIRTH_DATE_FIELD));
    const phone = String(body?.phone ?? '').trim();
    const birthDate = String(body?.birthDate ?? '').trim();
    if (phoneMode !== SignupFieldMode.OFF) {
      if (!phone && phoneMode === SignupFieldMode.REQUIRED) return this.refuse('A phone number is required', AuthErrorCode.PHONE_REQUIRED);
      if (phone && !SignupProfile.isPhone(phone)) return this.refuse('Enter a valid phone number', AuthErrorCode.PHONE_INVALID);
      if (phone) this.record.phone = phone;
    }
    if (birthMode !== SignupFieldMode.OFF) {
      if (!birthDate && birthMode === SignupFieldMode.REQUIRED) return this.refuse('A birth date is required', AuthErrorCode.BIRTH_DATE_REQUIRED);
      if (birthDate && !this.isPastDate(birthDate)) return this.refuse('Enter a real birth date', AuthErrorCode.BIRTH_DATE_INVALID);
      if (birthDate) this.record.birthDate = birthDate;
    }
    return null;
  }

  /** Writes what was accepted onto the new account's person record. */
  async save(user: { id: unknown; email: string; firstName?: string; lastName?: string }): Promise<void> {
    if (Object.keys(this.record).length === 0) return;
    const people = new PeopleSelfService(this.db);
    await people.updateSelf(await people.resolveSelf(user), this.record);
  }

  private refuse(error: string, code: AuthErrorCode): { error: string; code: string } {
    return { error, code: code.value };
  }

  private static isPhone(value: string): boolean {
    const digits = value.replace(/\D/g, '').length;
    return value.length <= 32 && /^\+?[\d\s().-]+$/.test(value) && digits >= 6 && digits <= 15;
  }

  private isPastDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) && value >= '1900-01-01' && date.getTime() <= this.now().getTime();
  }
}
