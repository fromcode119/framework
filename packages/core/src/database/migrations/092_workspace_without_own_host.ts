import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';

/**
 * A workspace may have no address of its own.
 *
 * One sold by a site that has a console for all its customers is opened there, through the person's
 * session, so a host of its own (`<name>.<domain>`) was only a second, unused door — and every sign-up
 * put one more of them on the platform. `primary_host` therefore accepts NULL; it stays UNIQUE, and
 * NULLs never collide. A site still needs a host, which the identity enforces before anything is written.
 *
 * PostgreSQL only: multi-site runs on PostgreSQL alone, and a single-site install has no workspaces.
 */
export class WorkspaceWithoutOwnHostMigration extends BaseMigration {
  readonly version = 92;
  readonly name = 'Workspace without its own host';
  /** Loosens a constraint; the running release never writes NULL, so nothing it does changes. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    if (db.dialect !== 'postgres') return;
    if (!(await db.tableExists('_system_tenants'))) return;
    await db.execute(Sql.raw('ALTER TABLE "_system_tenants" ALTER COLUMN "primary_host" DROP NOT NULL'));
  }
}
