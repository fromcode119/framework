import { AppPathConstants, CoercionUtils, SignupFieldMode, SystemConstants } from '@fromcode119/core';
import { IDatabaseManager } from '@fromcode119/database';
import { PeopleSelfService } from '@api/services/people-self-service';

/**
 * The page after a provider sign-in that asks for the phone number and birth date the site's sign-up form
 * asks for: no provider reliably gives either. Somebody whose record has them is never asked. A site that
 * makes a field optional asks once; one that requires it asks at each sign-in until it is given.
 */
export class SignupDetailsStep {
  constructor(
    private readonly db: IDatabaseManager,
    private readonly read: (key: string) => Promise<string | null>,
    private readonly write: (key: string, value: string) => Promise<unknown>,
  ) {}

  /** Where the signed-in person goes: `returnTo`, or the page that asks, which then leads to `returnTo`. */
  async pathFor(user: { id: number; email?: string }, siteId: string, returnTo: string): Promise<string> {
    const phone = SignupFieldMode.of(await this.read(SystemConstants.META_KEY.SIGNUP_PHONE_FIELD));
    const birthDate = SignupFieldMode.of(await this.read(SystemConstants.META_KEY.SIGNUP_BIRTH_DATE_FIELD));
    if (phone === SignupFieldMode.OFF && birthDate === SignupFieldMode.OFF) return returnTo;

    const person = await new PeopleSelfService(this.db).findSelf(user);
    const missing = [
      ...(CoercionUtils.toString(person?.phone).trim() ? [] : [phone]),
      ...(CoercionUtils.toString(person?.birthDate).trim() ? [] : [birthDate]),
    ].filter((mode) => mode !== SignupFieldMode.OFF);
    if (missing.length === 0) return returnTo;

    if (!missing.includes(SignupFieldMode.REQUIRED)) {
      const asked = SignupDetailsStep.askedKey(user.id, siteId);
      if (await this.read(asked)) return returnTo;
      await this.write(asked, new Date().toISOString());
    }
    return `${AppPathConstants.AUTH.YOUR_DETAILS}?next=${encodeURIComponent(returnTo)}`;
  }

  /** When this site asked this account; the same person on another site is asked there. */
  private static askedKey(userId: number, siteId: string): string {
    return `user:${userId}:signup_details_asked:${siteId}`;
  }
}
