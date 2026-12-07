import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';

/**
 * Every key that points at a site follows it when the site's id changes.
 *
 * Keys referencing `_system_tenants(id)` are deleted with the site, but a change of the id was refused,
 * so a site could never take a new id while anything pointed at it (`TenantIdRenamer`). `ON UPDATE
 * CASCADE` lets the database carry each one along with the registry row.
 *
 * The keys are found in the catalogue rather than listed, so one added later is not missed by a list
 * nobody updated. One `ALTER TABLE` per key drops and re-adds it in the same statement, so a key is
 * never missing for a moment and its deletion rule is kept as it was. Postgres only: the other drivers
 * do not enforce these keys.
 */
export class SiteReferencesFollowIdChangesMigration extends BaseMigration {
  readonly version = 85;
  readonly name = 'Site references follow id changes';
  /** Only how existing keys react to an update the running release never makes. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    if (db.dialect !== 'postgres') return;
    const keys = await db.queryRaw(
      `SELECT con.conname AS name, child.relname AS child, pg_get_constraintdef(con.oid) AS definition
         FROM pg_constraint con
         JOIN pg_class child ON child.oid = con.conrelid
         JOIN pg_class parent ON parent.oid = con.confrelid
         JOIN pg_namespace ns ON ns.oid = parent.relnamespace
        WHERE con.contype = 'f' AND parent.relname = '_system_tenants' AND ns.nspname = current_schema()
          AND con.confupdtype <> 'c'`,
    );
    for (const key of keys) {
      const definition = String(key.definition);
      const updated = /ON UPDATE /i.test(definition)
        ? definition.replace(/ON UPDATE (NO ACTION|RESTRICT|SET NULL|SET DEFAULT)/i, 'ON UPDATE CASCADE')
        : `${definition} ON UPDATE CASCADE`;
      await db.execute(Sql.raw(
        `ALTER TABLE "${String(key.child)}" DROP CONSTRAINT "${String(key.name)}", `
        + `ADD CONSTRAINT "${String(key.name)}" ${updated}`,
      ));
    }
  }
}
