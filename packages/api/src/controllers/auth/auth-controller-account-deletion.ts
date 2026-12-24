import { Response } from 'express';
import {
  AccountRemoval, AccountScope, ConsoleRoles, PersonalDataErasureService, RequestContextUtils, SignupFieldMode, SystemConstants, TenantMembershipService, TenantRegistryService, TenantResolverService,
} from '@fromcode119/core';
import { AuthControllerAccount } from '@api/controllers/auth/auth-controller-account';
import { ErasureSignInLock } from '@api/services/erasure-sign-in-lock';

/**
 * The signed-in person deleting their account: from the site they are on, or — for a circle's account
 * used on several of its sites — from all of them, if that is what they choose.
 */
export class AuthControllerAccountDeletion extends AuthControllerAccount {
  /** The other sites this account is used on, so the person can be told before choosing. */
  async accountDeletionChoices(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: userId });
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (await this.operatesTheConsole(user)) return res.json({ managedInConsole: true, sites: [] });
    return res.json({ managedInConsole: false, sites: await this.sitesOfCircleAccount(user) });
  }

  /**
   * GDPR erasure — the signed-in user deletes their OWN account. Gated by {@link confirmPresence}
   * (password, or a fresh Apple/Google sign-in for an account without one), irreversible.
   *
   * DELEGATES to `PersonalDataErasureService`, which is the same code a DSAR erasure runs. There
   * were two implementations of "erase a person" in this codebase and they disagreed: this one
   * tombstoned the account and nothing else, leaving the person record, its addresses, the site
   * membership and every journal entry untouched. Worse, it tombstoned the account UNCONDITIONALLY —
   * and one account can hold several sites. Somebody closing their account on one site took their own
   * login away on every other site they held.
   *
   * The service applies the rule that fixes both: erase everything belonging to THIS site, and
   * tombstone the shared account only when this site was the last one holding it. When it is not,
   * the account survives and the caller is told why. `everywhere` runs it on every site that holds a
   * circle's account.
   *
   * Locking sign-in stays HERE: hashing is the auth manager's business, not the database layer's.
   */
  async deleteMyAccount(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: userId });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const refused = await this.confirmPresence(req, user);
    if (refused) return res.status(400).json({ error: refused });

    if (await this.operatesTheConsole(user)) {
      return res.status(409).json({ error: 'This account manages sites. It is removed from the console, not here.' });
    }

    const shared = (await this.sitesOfCircleAccount(user)).length > 1;
    const everywhere = req.body?.everywhere === true;
    if (everywhere && !shared) return res.status(400).json({ error: 'This account is not shared between sites.' });
    // Leaving one site of a circle keeps the account working on the others, password included.
    const leavesOneSite = shared && !everywhere;

    // Every dataset the platform holds — its own and every plugin's — each under the operator's policy
    // for the site. No override is passed: a subject may not elect their own retention.
    const account = everywhere
      ? (await new AccountRemoval(this.db).erase(userId, { signInLocked: true }))!
      : (await new PersonalDataErasureService(this.db).eraseAll(
        { email: String(user.email ?? ''), userId }, { signInLocked: !leavesOneSite },
      ))[PersonalDataErasureService.ACCOUNT_ID];

    // An account is kept for two different reasons and the subject must be told which. `retained > 0`
    // only ever means "shared with another site"; a RETAIN strategy keeps the row and reports zero of
    // everything, so reading the count alone told someone whose operator had chosen retention that
    // their account had been deleted. That is the one sentence a subject exercising Art. 17 must be
    // able to rely on, so it is decided from the STRATEGY that actually ran.
    const keptByPolicy = account.strategy === PersonalDataErasureService.RETAIN_STRATEGY;
    const keptAsShared = account.retained > 0;

    // Otherwise sign-in is locked: the person asked to be gone, and a live password on a retained
    // account is not what they asked for.
    if (leavesOneSite) await this.upsertMeta(AccountScope.leftSiteKey(userId, String(RequestContextUtils.getTenantId())), new Date().toISOString());
    else await ErasureSignInLock.lock(this.db, this.auth, userId);
    if (!leavesOneSite) await this.db.withPlatformAdmin(() => this.db.delete(SystemConstants.TABLE.META, { key: SignupFieldMode.pendingKey(userId) }));
    await this.revokeAllSessionsForUser(userId);
    // No address or client IP: this line is written AFTER the journals were anonymised.
    await this.manager.writeLog('INFO', `Account self-deleted for user ${userId}${everywhere ? ' on every site' : ''}`, 'system', { event: 'auth.accountDeleted', userId }).catch(() => {});

    return res.json({
      success: true,
      message: AuthControllerAccountDeletion.outcomeMessage(keptByPolicy, keptAsShared),
      accountRetained: keptByPolicy || keptAsShared,
      accountRetainedReason: (keptByPolicy ? account.reason : account.retainedReason) || '',
    });
  }

  /**
   * Whether the account runs anything: erasing it from a site's account page would end somebody's
   * way into the console, the platform owner's included. Those are removed in the console, by the
   * rules that apply there.
   */
  private async operatesTheConsole(user: any): Promise<boolean> {
    if (user.is_platform_owner || user.is_platform_admin) return true;
    if ((await this.resolveEffectiveRoles(user)).includes('admin')) return true;
    const memberships = new TenantMembershipService(this.db);
    const rows: any[] = await this.db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { user_id: String(user.id) } });
    const consoleRoles = new ConsoleRoles(this.db);
    for (const row of rows) {
      const siteId = String(row?.tenant_id ?? '');
      if (await consoleRoles.open(siteId, (await memberships.rolesForMembership(String(user.id), siteId)) ?? [])) return true;
    }
    return false;
  }

  /**
   * The sites of its circle that hold a circle's account, this one included, by the address people
   * know them by. Empty for every other account: there is nothing to choose.
   */
  private async sitesOfCircleAccount(user: any): Promise<Array<{ host: string; current: boolean }>> {
    const here = String(RequestContextUtils.getTenantId() ?? '').trim();
    if (!here || !AccountScope.isCircle(user.account_scope)) return [];
    const memberships: any[] = await this.db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { user_id: String(user.id) } });
    const held = new Set(memberships.map((row) => String(row?.tenant_id ?? '')));
    const sites = await new TenantRegistryService(this.db, TenantResolverService.shared(this.db)).list();
    return sites.filter((site) => site.id === here || held.has(site.id))
      .map((site) => ({ host: site.primaryHost || site.slug, current: site.id === here }));
  }

  /** What the subject is told, per reason the account survived. Never "deleted" when it was not. */
  private static outcomeMessage(keptByPolicy: boolean, keptAsShared: boolean): string {
    if (keptByPolicy) {
      return 'Your data on this site has been deleted. Your sign-in account is kept under this site\'s '
        + 'retention policy, and the reason is stated below.';
    }
    if (keptAsShared) {
      return 'Your data on this site has been deleted. Your sign-in account is shared with other sites '
        + 'and was kept there.';
    }
    return 'Your account has been deleted.';
  }
}
