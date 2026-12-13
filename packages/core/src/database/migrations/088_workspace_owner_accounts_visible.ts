import { BaseMigration, IDatabaseManager } from '@fromcode119/database';

/**
 * A site's connection also sees the accounts that are MEMBERS of it, whatever scope they were made in.
 *
 * Until now only a console account could be seen outside its own scope. The person a site sells a
 * workspace to signed up on that site, so their account belongs to the site — and inside the workspace
 * it bought, the one account it exists for was invisible: the console answered "User not found" to its
 * own owner. Re-applying the account policy (migration 80) installs the wider rule.
 *
 * Rolling safe: it only lets a site see rows the running release already treats as its members.
 */
export class WorkspaceOwnerAccountsVisibleMigration extends BaseMigration {
  readonly version = 88;
  readonly name = 'Workspace owner accounts visible';
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    if ((await db.getColumns('users')).length && db.supportsTenantIsolation()) await db.tenantIsolation.isolateAccounts();
  }
}
