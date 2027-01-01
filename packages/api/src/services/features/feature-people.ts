import { SystemConstants } from '@fromcode119/core';
import { IFeaturePerson } from '@api/services/features/interfaces/feature-person.interface';
import { TenantUserScope } from '@api/services/request/tenant-user-scope';

/**
 * The accounts a feature can be opened to: those of the site the request stands in (TenantUserScope), with the
 * name the site's own directory keeps for them, or the account's where it keeps none.
 */
export class FeaturePeople {
  private static readonly RESULTS = 8;
  /** Matches read before the rest of a typed name is compared. */
  private static readonly READ = 200;

  constructor(private readonly db: any, private readonly scope: TenantUserScope) {}

  /** The named accounts that this site has; one that left the site is not among them. */
  async byIds(ids: readonly string[]): Promise<IFeaturePerson[]> {
    const wanted = [...new Set(ids.map(Number))].filter((id) => Number.isFinite(id) && this.scope.allows(id));
    if (!wanted.length) return [];
    const [accounts, people] = await Promise.all([
      this.db.find(SystemConstants.TABLE.USERS, { where: { id: { in: wanted } }, limit: wanted.length }),
      this.db.find(SystemConstants.TABLE.PEOPLE, { where: { user_id: { in: wanted } } }),
    ]);
    const names = new Map((people as Record<string, unknown>[]).map((row) => [Number(row.user_id), row]));
    const found = new Map((accounts as Record<string, unknown>[]).map((row) => [Number(row.id), FeaturePeople.present(row, names.get(Number(row.id)))]));
    return wanted.flatMap((id) => found.get(id) ?? []);
  }

  /** People whose name or email holds every word typed, by name. */
  async search(typed: string): Promise<IFeaturePerson[]> {
    const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length || this.scope.ids?.length === 0) return [];
    const within = this.scope.ids;
    const [accounts, people] = await Promise.all([
      this.db.find(SystemConstants.TABLE.USERS, {
        ...(within ? { where: { id: { in: within } } } : {}),
        search: { columns: ['email', 'first_name', 'last_name', 'username'], value: words[0] }, limit: FeaturePeople.READ,
      }),
      this.db.find(SystemConstants.TABLE.PEOPLE, {
        search: { columns: ['display_name', 'first_name', 'last_name', 'email'], value: words[0] }, limit: FeaturePeople.READ,
      }),
    ]);
    const ids = [...(accounts as Record<string, unknown>[]).map((row) => row.id), ...(people as Record<string, unknown>[]).map((row) => row.user_id).filter(Boolean)];
    return (await this.byIds(ids.map(String)))
      .filter((person) => words.every((word) => `${person.name} ${person.email}`.toLowerCase().includes(word)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, FeaturePeople.RESULTS);
  }

  private static present(account: Record<string, unknown>, person?: Record<string, unknown>): IFeaturePerson {
    const text = (value: unknown): string => String(value ?? '').trim();
    const email = text(account.email);
    const own = [text(account.first_name), text(account.last_name)].filter(Boolean).join(' ');
    const listed = text(person?.display_name) || [text(person?.first_name), text(person?.last_name)].filter(Boolean).join(' ');
    return { id: String(account.id), name: listed || own || text(account.username) || email, email };
  }
}
