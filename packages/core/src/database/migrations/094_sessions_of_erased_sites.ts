import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';

/**
 * Ends the sessions that are still bound to a site which no longer exists.
 *
 * Erasing a site left its sessions behind, so whoever held one kept landing in a console with
 * nothing behind it, told they were not a member of the site that sold it to them. The eraser now
 * ends them with the site; this removes the ones it left before. Signing a person out is all it does:
 * their account, and every site that still exists, are untouched.
 */
export class SessionsOfErasedSitesMigration extends BaseMigration {
  readonly version = 94;
  readonly name = 'Sessions of erased sites';
  /** Removes only sessions no running release can serve: their site is gone. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    if (db.dialect !== 'postgres') return;
    if (!(await db.tableExists('_system_sessions')) || !(await db.tableExists('_system_tenants'))) return;
    await db.execute(Sql.raw(
      'DELETE FROM "_system_sessions" s WHERE s.tenant_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "_system_tenants" t WHERE t.id = s.tenant_id)',
    ));
  }
}
