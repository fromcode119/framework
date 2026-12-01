import { RoleCatalog } from '@core/tenant/role-catalog';

/**
 * Which roles open a site's console: `admin`, and any role that carries at least one permission.
 *
 * Only `admin` used to count, so an employee given a scoped role — a site editor, a staff member
 * who keeps their own schedule — signed in to "No site access", and on the site's own console host
 * was refused outright. A role with no permissions (customer, partner) still opens nothing: there is
 * nothing in a console it could do.
 */
export class ConsoleRoles {
  private static readonly ADMIN_ROLE = 'admin';

  constructor(private readonly db: any) {}

  /** Whether any of `roles` opens the console of `siteId`: the platform's roles AND that site's own count. */
  async open(siteId: string, roles: string[]): Promise<boolean> {
    if (roles.includes(ConsoleRoles.ADMIN_ROLE)) return true;
    if (!roles.length) return false;
    const catalog = await new RoleCatalog(this.db).list(siteId);
    const slugs = new Set(catalog.filter((role) => role.permissions.length > 0).map((role) => role.slug.trim().toLowerCase()));
    return roles.some((role) => slugs.has(role));
  }
}
