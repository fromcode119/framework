import { createHash, randomBytes } from 'crypto';
import { SystemConstants } from '@core/constants/system.constants';
import { CoercionUtils } from '@core/utils/coercion-utils';

/**
 * Signed in on the site that sold you a workspace, you go straight into that workspace's console.
 *
 * The two live on different hosts, so the site's session cannot follow. The site hands the browser a
 * key valid for ONE workspace, ONE account and one minute; the workspace's own address spends it once and
 * signs the account in there. Without it the person signed in on the site, landed on an account page, and
 * had to find their console's address and sign in again.
 *
 * Rows live in the platform's meta scope (raw keys, never a setting): the key, and one live key per
 * account, so a new sign-in retires an unspent one instead of leaving it behind.
 */
export class WorkspaceConsoleHandoff {
  static readonly TTL_MS = 60_000;
  private static readonly SPENT = 'spent';

  constructor(private readonly db: any) {}

  static tokenKey(hash: string): string {
    return `auth:workspace_console:${hash}`;
  }

  static userKey(userId: string): string {
    return `user:${userId}:workspace_console_hash`;
  }

  static hash(token: string): string {
    return createHash('sha256').update(String(token ?? '')).digest('hex');
  }

  /**
   * A key into `workspaceId` for `userId`, issued by the site `sellerSiteId`; the raw key is returned once
   * and never stored. The issuing site is kept so the entry can insist the browser came from it, and
   * `openedBy` (the token id of the session there) so signing out of the console ends that one too.
   */
  async issue(userId: string, workspaceId: string, sellerSiteId: string, now = Date.now(), openedBy = ''): Promise<string> {
    const user = CoercionUtils.toString(userId).trim();
    const workspace = CoercionUtils.toString(workspaceId).trim();
    if (!user || !workspace) throw new Error('WorkspaceConsoleHandoff.issue: a key is always for one account and one workspace.');
    const token = randomBytes(32).toString('hex');
    const hash = WorkspaceConsoleHandoff.hash(token);
    const payload = JSON.stringify({ userId: user, tenantId: workspace, sellerSiteId: CoercionUtils.toString(sellerSiteId).trim(), openedBy, expiresAt: new Date(now + WorkspaceConsoleHandoff.TTL_MS).toISOString() });
    await this.db.withPlatformAdmin(async () => {
      const previous = CoercionUtils.toString((await this.db.findOne(SystemConstants.TABLE.META, { key: WorkspaceConsoleHandoff.userKey(user) }))?.value).trim();
      if (previous) await this.db.delete(SystemConstants.TABLE.META, { key: WorkspaceConsoleHandoff.tokenKey(previous) });
      await this.db.insert(SystemConstants.TABLE.META, { key: WorkspaceConsoleHandoff.tokenKey(hash), value: payload });
      await this.upsert(WorkspaceConsoleHandoff.userKey(user), hash);
    });
    return token;
  }

  /**
   * Spends a key on the workspace it was issued for: the account and the issuing site, or null when it is
   * unknown, spent, expired, or for another workspace. Single use is enforced by the write itself — the stored value is
   * part of the filter, so two browsers with the same key race on the database and one gets nothing.
   */
  async spend(token: string, tenantId: string, now = Date.now()): Promise<{ userId: string; sellerSiteId: string; openedBy: string } | null> {
    const here = CoercionUtils.toString(tenantId).trim();
    if (!token || !here) return null;
    const key = await this.take(token, now);
    return key && key.tenantId === here ? { userId: key.userId, sellerSiteId: key.sellerSiteId, openedBy: key.openedBy } : null;
  }

  /**
   * Spends a key on a CUSTOMERS' console, the one address for every workspace its sites sell: the key is
   * accepted when one of them issued it, and carries which workspace to open.
   */
  async spendOnCustomerConsole(token: string, sellerSiteIds: string | readonly string[], now = Date.now()): Promise<{ userId: string; sellerSiteId: string; tenantId: string; openedBy: string } | null> {
    const sellers = [sellerSiteIds].flat().filter(Boolean);
    if (!token || !sellers.length) return null;
    const key = await this.take(token, now);
    return key && sellers.includes(key.sellerSiteId) ? key : null;
  }

  /** Takes the key once, whatever it is for: null when unknown, already spent, or expired. */
  private async take(token: string, now: number): Promise<{ userId: string; sellerSiteId: string; tenantId: string; openedBy: string } | null> {
    const key = WorkspaceConsoleHandoff.tokenKey(WorkspaceConsoleHandoff.hash(token));
    return this.db.withPlatformAdmin(async () => {
      const raw = CoercionUtils.toString((await this.db.findOne(SystemConstants.TABLE.META, { key }))?.value);
      if (!raw || raw === WorkspaceConsoleHandoff.SPENT) return null;
      const taken = await this.db.update(SystemConstants.TABLE.META, { key, value: raw }, { value: WorkspaceConsoleHandoff.SPENT });
      if (!taken) return null;
      await this.db.delete(SystemConstants.TABLE.META, { key });
      let payload: any = null;
      try { payload = JSON.parse(raw); } catch { return null; }
      const expires = new Date(CoercionUtils.toString(payload?.expiresAt)).getTime();
      if (!Number.isFinite(expires) || expires < now) return null;
      const userId = CoercionUtils.toString(payload?.userId);
      const tenantId = CoercionUtils.toString(payload?.tenantId);
      return userId && tenantId ? { userId, tenantId, sellerSiteId: CoercionUtils.toString(payload?.sellerSiteId), openedBy: CoercionUtils.toString(payload?.openedBy) } : null;
    });
  }

  private async upsert(key: string, value: string): Promise<void> {
    if (await this.db.findOne(SystemConstants.TABLE.META, { key })) await this.db.update(SystemConstants.TABLE.META, { key }, { value });
    else await this.db.insert(SystemConstants.TABLE.META, { key, value });
  }
}
