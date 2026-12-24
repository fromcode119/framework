import { RequestContextUtils } from '@core/context/request-context';
import { SystemConstants } from '@core/constants/system.constants';
import { SignupFieldMode } from '@core/constants/signup-field-mode.constants';
import { PersonalDataErasureService } from '@core/plugin/services/people/personal-data-erasure-service';
import { AccountRemovalError } from '@core/plugin/services/people/account-removal-error';
import { IPersonalDataErasureOutcome } from '@core/plugin/services/interfaces/personal-data-erasure-outcome.interface';

/**
 * Erases everything about an account before an administrator removes it, on EVERY site that holds it,
 * through the same service as a self-delete: each site under its own policy, plugin data and files
 * included, and each written to the erasure list so a restored backup erases it again.
 *
 * Removing the account row alone left all of that behind, tied to a number nothing could resolve.
 */
export class AccountRemoval {
  constructor(private readonly db: any) {}

  /**
   * Throws when any dataset could not be erased: the account is what a second attempt finds it by.
   * Returns the account's own outcome on the last site, or null when there is no such account.
   */
  async erase(userId: number | string, options: { signInLocked?: boolean } = {}): Promise<IPersonalDataErasureOutcome | null> {
    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: userId });
    if (!user) return null;
    let account: IPersonalDataErasureOutcome | null = null;
    const subject = { email: String(user.email ?? ''), userId: user.id };
    const sites = await this.sites(String(user.id));
    const failed: string[] = [];
    const run = async () => {
      const results = await new PersonalDataErasureService(this.db).eraseAll(subject, options);
      account = results[PersonalDataErasureService.ACCOUNT_ID] ?? account;
      for (const [id, outcome] of Object.entries(results)) {
        if (outcome.error) failed.push(`${id}: ${outcome.error}`);
      }
    };
    // One at a time: the account is tombstoned by whichever site turns out to be the last holding it.
    for (const tenantId of sites) await this.inSite(tenantId, run);
    if (!sites.length) await run();
    if (failed.length) throw new AccountRemovalError(failed);
    await this.db.withPlatformAdmin(() => this.db.delete(SystemConstants.TABLE.META, { key: SignupFieldMode.pendingKey(user.id) }));
    return account;
  }

  private async sites(userId: string): Promise<string[]> {
    const rows: any[] = await this.db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { user_id: userId } });
    return [...new Set(rows.map((row) => String(row?.tenant_id ?? '')).filter(Boolean))];
  }

  private async inSite(tenantId: string, work: () => Promise<void>): Promise<void> {
    if (RequestContextUtils.getTenantId() === tenantId) return work();
    const store = { ...(RequestContextUtils.storage.getStore() ?? {}), tenantId };
    await RequestContextUtils.storage.run(store as never, () => this.db.withTenant(tenantId, work));
  }
}
