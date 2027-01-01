import { Schema } from '@fromcode119/database';
import { CoercionUtils } from '@fromcode119/core';

/**
 * How many accounts on the whole box hold a role.
 *
 * An account's roles live in two places: its own `roles` list, which is what authorization reads, and
 * the `_system_users_roles` rows. An account made by the first-run setup has only the first, so counting
 * the rows alone said nobody was an administrator to the administrator reading it. Both are read, and an
 * account named in both counts once — the way the people list merges them.
 */
export class PlatformRoleHolders {
  private constructor(private readonly holders: ReadonlyMap<string, ReadonlySet<number>>) {}

  static async read(db: any): Promise<PlatformRoleHolders> {
    const [rows, accounts] = await Promise.all([
      db.find(Schema.systemUsersToRoles, { columns: { userId: true, roleSlug: true } }),
      db.find(Schema.users, { columns: { id: true, roles: true } }),
    ]);
    const holders = new Map<string, Set<number>>();
    const add = (slug: unknown, id: unknown): void => {
      const key = CoercionUtils.toString(slug);
      if (!key) return;
      holders.set(key, (holders.get(key) ?? new Set<number>()).add(Number(id)));
    };
    for (const row of rows ?? []) add(row.roleSlug, row.userId);
    for (const account of accounts ?? []) {
      for (const slug of Array.isArray(account.roles) ? account.roles : []) add(slug, account.id);
    }
    return new PlatformRoleHolders(holders);
  }

  holdersOf(slug: string): number {
    return this.holders.get(slug)?.size ?? 0;
  }

  holderIds(slug: string): number[] {
    return [...(this.holders.get(slug) ?? [])];
  }
}
