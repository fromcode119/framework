import { Enum } from '@fromcode119/react-class-components/lang';

/**
 * The `state` column shared by tenant records, tenant memberships, and the per-tenant plugin and theme
 * rows. Was declared privately, and identically, in four separate classes (2026-09-09).
 *
 * Compare against `.value` — the rows hold raw strings, and an Enum instance tested against a string is
 * always false.
 */
export class TenantState extends Enum {
  static readonly ACTIVE = new TenantState('active');

  static readonly INACTIVE = new TenantState('inactive');

  /**
   * A tenant put away: nothing of it is deleted, and like any other that is not active it has no console, no
   * background work and no visitors. Its address still answers with its closed page, never with its pages.
   */
  static readonly ARCHIVED = new TenantState('archived');

  private constructor(value: string) {
    super(value);
  }
}
