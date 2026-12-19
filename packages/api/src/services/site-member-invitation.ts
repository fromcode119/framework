import { AccountScope, ConsoleRoles, CoercionUtils, RequestContextUtils, SoldWorkspaceShortAddress, SystemConstants, TenantMembership, TenantMembershipService, TenantResolverService } from '@fromcode119/core';
import { SiteMemberInvitationError } from '@api/services/site-member-invitation-error';

/**
 * Adding a person to the site in scope from its Users (Team) page: a new account for a new address,
 * or the person's own console account when they already have one.
 *
 * One address is one person, and a role on a console is always held by their console account
 * (`MembershipAccountScope`). The page used to make a second account for the address first and only
 * then find out: the role was refused (inside the site the person's console account cannot even be
 * seen, so the refusal came from the database as a raw unique-key error), the person never got in,
 * and the site was left holding an orphan account with that address and a membership of its own.
 *
 * An account created in the platform scope (no site selected) is a platform-level account, and is
 * made as before.
 */
export class SiteMemberInvitation {
  /** What the seller's own sign-up gives its buyers on the seller's site. */
  static readonly SELLER_ROLE = 'customer';

  constructor(
    private readonly db: any,
    private readonly users: { saveUser(id: number | null, data: any, options?: { identity?: boolean }): Promise<unknown> },
  ) {}

  /** `joined` is true when the person already had an account and was given the role on it. */
  async add(body: Record<string, unknown>): Promise<{ id: unknown; joined: boolean }> {
    const tenantId = CoercionUtils.toString(RequestContextUtils.getTenantId()).trim();
    if (!tenantId) return { id: await this.users.saveUser(null, body), joined: false };
    const roles = SiteMemberInvitation.rolesOf(body?.roles);
    const memberships = new TenantMembershipService(this.db);
    const existing = await new ConsoleRoles(this.db).open(tenantId, roles)
      ? await this.consoleAccount(CoercionUtils.toString(body?.email))
      : null;
    if (existing) {
      await this.ensureMayLink(existing, tenantId);
      await memberships.grant(existing, tenantId, roles);
      await this.letInThroughSeller(existing, tenantId);
      return { id: Number(existing), joined: true };
    }
    const created = await this.users.saveUser(null, body);
    try {
      await memberships.grant(CoercionUtils.toString(created), tenantId, roles);
    } catch (error) {
      await this.discard(created, tenantId);
      throw error;
    }
    // Only an account whose owner sets the password (from the emailed link, which proves the address) is let
    // in on the seller's site: one the inviter gave a password would sign the inviter in there under its name.
    // The same test the account is made with (`password || generated`), so no value slips between the two.
    if (!body.password) await this.letInThroughSeller(CoercionUtils.toString(created), tenantId);
    return { id: created, joined: false };
  }

  static rolesOf(value: unknown): string[] {
    return Array.isArray(value) ? value.map((role) => CoercionUtils.toString(role).trim()).filter(Boolean) : [];
  }

  /**
   * The console account answering to this address. Read past the site's row security on purpose: a
   * site sees only its own accounts and the console accounts already working there, and the person
   * being invited is, by definition, not one of those yet. Only the id leaves this method.
   */
  private async consoleAccount(email: string): Promise<string | null> {
    const address = email.trim();
    if (!address) return null;
    const row = await this.db.withPlatformAdmin(() => this.db.findOne(SystemConstants.TABLE.USERS, { email: address, account_scope: AccountScope.CONSOLE }));
    return row?.id !== undefined && row?.id !== null ? CoercionUtils.toString(row.id) : null;
  }

  /**
   * The create path only ADDS a person. Someone already on the team is changed from the list, where the
   * owner's protection and the role rules apply — otherwise re-inviting an address would rewrite an
   * existing member's roles, the owner's included. And an account that, once added, would count as
   * this site's own (no other site, not the platform's) is not linked: a site may change the email and
   * password of an account it alone holds, so linking it would hand the site an account it never made.
   */
  private async ensureMayLink(userId: string, tenantId: string): Promise<void> {
    const rows = await this.db.withPlatformAdmin(() => this.db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { user_id: userId } })) ?? [];
    const memberships = rows.map((row: Record<string, unknown>) => TenantMembership.from(row));
    if (memberships.some((membership: TenantMembership) => membership.tenantId === tenantId && membership.isActive)) {
      throw SiteMemberInvitationError.alreadyMember();
    }
    const platformAdmin = await this.db.withPlatformAdmin(() => this.db.findOne(SystemConstants.TABLE.USERS, { id: Number(userId), is_platform_admin: true }));
    if (platformAdmin || !memberships.some((membership: TenantMembership) => membership.tenantId !== tenantId)) {
      throw SiteMemberInvitationError.notShared();
    }
  }

  /**
   * A workspace sold through its seller's customers' console has no sign-in of its own: its people sign in
   * on the seller's site, which then opens the console for them. That sign-in only finds the seller's own
   * people, so someone added here who is not yet one of them could never get in. They are made one, as the
   * seller's sign-up makes its buyers: a customer of the seller, which opens nothing in its console. Any
   * membership they already hold there, in any state, is left as it is: one the seller suspended stays so.
   */
  private async letInThroughSeller(userId: string, tenantId: string): Promise<void> {
    const resolver = TenantResolverService.shared(this.db);
    const seller = await SoldWorkspaceShortAddress.sellerOf(this.db, resolver, await resolver.resolveById(tenantId));
    if (!seller) return;
    const memberships = new TenantMembershipService(this.db);
    await this.db.withPlatformAdmin(async () => {
      if (await memberships.rolesForMembership(userId, seller.id) !== null) return;
      await memberships.grant(userId, seller.id, [SiteMemberInvitation.SELLER_ROLE]);
    });
  }

  /** Removes an account this request made and could not give the role, so a refusal leaves nothing behind. */
  private async discard(created: unknown, tenantId: string): Promise<void> {
    const id = CoercionUtils.toRelationId(created);
    if (id === null) return;
    await this.db.withPlatformAdmin(async () => {
      await this.db.delete(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { user_id: CoercionUtils.toString(id), tenant_id: tenantId });
      await this.db.delete(SystemConstants.TABLE.USERS, { id });
    });
  }
}
