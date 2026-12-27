import { RequestContextUtils } from '@core/context/request-context';
import { SystemConstants } from '@core/constants/system.constants';
import { PersonalDataStrategy } from '@core/plugin/services/people/enums/personal-data-strategy.enum';
import { IPersonalDataErasure } from '@core/plugin/services/interfaces/personal-data-erasure.interface';
import { IPersonalDataSubject } from '@core/plugin/services/interfaces/personal-data-subject.interface';
import { PersonalDataSubjectReader } from '@core/plugin/services/people/personal-data-subject-reader';

/**
 * What signing in keeps about a person beside the account row, in `_system_meta`: the `user:<id>:…`
 * rows (password history, second factors, API tokens, pending-token pointers), the attempt counters
 * keyed by their address, and the tokens whose value names their account or address.
 *
 * It belongs to the ACCOUNT, so it goes only when the account does: while another site still holds the
 * account, its owner still signs in with these rows.
 */
export class PersonalDataSignInRecords {
  /** Counters keyed `<prefix><address>` or `<prefix><address>|<ip>`. */
  private static readonly BY_ADDRESS = [
    'auth:login_throttle:', 'auth:password_reset_request:', 'auth:verification_resend:',
  ];

  /** Rows keyed by a token hash, whose JSON value says whose they are. */
  private static readonly BY_VALUE = [
    'auth:password_reset_token:', 'auth:email_change_token:', 'auth:verify_email_token:', 'auth:api_token:',
  ];

  constructor(private readonly db: any, private readonly reader: PersonalDataSubjectReader) {}

  async erase(subject: IPersonalDataSubject, strategy: string): Promise<IPersonalDataErasure> {
    const outcome = { strategy, erased: 0, anonymised: 0, retained: 0, remaining: 0 };
    if (strategy === PersonalDataStrategy.RETAIN.value) return outcome;
    const user = await this.reader.findUser(subject);
    if (user && await this.heldElsewhere(String(user.id))) {
      return { ...outcome, retained: 1, retainedReason: 'The sign-in account is shared with another site and was kept.', retainedNote: { key: 'sharedAccount' } };
    }
    const userId = user ? String(user.id) : '';
    const addresses = [...new Set([subject.email, user?.email]
      .map((value) => String(value ?? '').trim().toLowerCase()).filter(Boolean))];

    // Platform rows: only a connection carrying the platform marker may see or delete them.
    await this.db.withPlatformAdmin(async () => {
      for (const key of await this.keys(userId, addresses)) {
        await this.db.delete(SystemConstants.TABLE.META, { key });
        outcome.erased += 1;
      }
    });
    return outcome;
  }

  private async keys(userId: string, addresses: string[]): Promise<string[]> {
    const keys = new Set<string>();
    if (userId) {
      for (const row of await this.startingWith(`user:${userId}:`)) keys.add(row.key);
    }
    for (const prefix of PersonalDataSignInRecords.BY_ADDRESS) {
      for (const address of addresses) {
        const own = `${prefix}${address}`;
        for (const row of await this.startingWith(own)) {
          // A longer address that merely begins with theirs is somebody else's.
          if (row.key === own || row.key.startsWith(`${own}|`)) keys.add(row.key);
        }
      }
    }
    for (const prefix of PersonalDataSignInRecords.BY_VALUE) {
      for (const row of await this.startingWith(prefix)) {
        if (PersonalDataSignInRecords.names(row.value, userId, addresses)) keys.add(row.key);
      }
    }
    return [...keys];
  }

  private async startingWith(prefix: string): Promise<Array<{ key: string; value: string }>> {
    const rows = await this.db.find(SystemConstants.TABLE.META, { where: { key: { startsWith: prefix } }, limit: 0 });
    return (Array.isArray(rows) ? rows : [])
      .map((row: any) => ({ key: String(row?.key ?? ''), value: String(row?.value ?? '') }))
      .filter((row) => row.key.startsWith(prefix));
  }

  private async heldElsewhere(userId: string): Promise<boolean> {
    const tenantId = String(RequestContextUtils.getTenantId() ?? '');
    const memberships: any[] = await this.db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { user_id: userId } });
    return memberships.some((row) => String(row?.tenant_id ?? '') !== tenantId);
  }

  private static names(value: string, userId: string, addresses: string[]): boolean {
    let parsed: any;
    try {
      parsed = JSON.parse(value);
    } catch {
      return false;
    }
    if (userId && String(parsed?.userId ?? '') === userId) return true;
    return [parsed?.email, parsed?.oldEmail, parsed?.newEmail]
      .some((address) => addresses.includes(String(address ?? '').trim().toLowerCase()));
  }
}
