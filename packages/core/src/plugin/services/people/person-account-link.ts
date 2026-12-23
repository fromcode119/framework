import { SystemConstants } from '@core/constants/system.constants';
import { AccountDirectory } from '@core/tenant/accounts/account-directory';

/**
 * Keeps a person and the account with the same address together, whichever of the two is written first.
 * A purchase writes both, from two different places, and the person read "no account" beside a working one.
 * A person already linked, or an account that already has its person, is left as it is.
 */
export class PersonAccountLink {
  /** The person an account just made (or found) belongs to. */
  static async claim(db: any, userId: unknown, email: string): Promise<void> {
    if (userId == null || !email) return;
    if (await db.findOne(SystemConstants.TABLE.PEOPLE, { userId })) return;
    const person = await db.findOne(SystemConstants.TABLE.PEOPLE, { email });
    if (person && (person.userId ?? person.user_id ?? null) === null) {
      await db.update(SystemConstants.TABLE.PEOPLE, { id: person.id }, { userId });
    }
  }

  /** The account a person about to be written should carry, or null when there is none free. */
  static async accountFor(db: any, email: unknown): Promise<unknown> {
    const address = String(email ?? '').trim().toLowerCase();
    if (!address) return null;
    const account = await AccountDirectory.findByEmail(db, address);
    if (account?.id == null) return null;
    return (await db.findOne(SystemConstants.TABLE.PEOPLE, { userId: account.id })) ? null : account.id;
  }
}
