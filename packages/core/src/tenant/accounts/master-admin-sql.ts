/**
 * One owner, any number of administrators — and on Postgres, no connection that is bound to a site may
 * make either, whatever SQL it runs.
 */
export class MasterAdminSql {
  static statements(dialect: string): string[] {
    if (dialect === 'mysql') return [];
    if (dialect === 'sqlite') {
      return [
        'DROP INDEX IF EXISTS users_single_platform_owner',
        'CREATE UNIQUE INDEX IF NOT EXISTS users_one_owner ON users (is_platform_owner) WHERE is_platform_owner = 1',
      ];
    }
    return [
      'DROP INDEX IF EXISTS users_single_platform_owner',
      'CREATE UNIQUE INDEX IF NOT EXISTS users_one_owner ON users (is_platform_owner) WHERE is_platform_owner',
      `CREATE OR REPLACE FUNCTION fc_guard_platform_seats() RETURNS trigger LANGUAGE plpgsql AS $f$
       BEGIN
         IF fc_bound_tenant() IS NOT NULL AND (
              (TG_OP = 'INSERT' AND (NEW.is_platform_admin OR NEW.is_platform_owner))
           OR (TG_OP = 'UPDATE' AND (NEW.is_platform_admin IS DISTINCT FROM OLD.is_platform_admin
                                  OR NEW.is_platform_owner IS DISTINCT FROM OLD.is_platform_owner))) THEN
           RAISE EXCEPTION 'platform administrators are changed outside a site';
         END IF;
         RETURN NEW;
       END $f$`,
      'DROP TRIGGER IF EXISTS users_guard_platform_seats ON users',
      'CREATE TRIGGER users_guard_platform_seats BEFORE INSERT OR UPDATE ON users FOR EACH ROW EXECUTE FUNCTION fc_guard_platform_seats()',
    ];
  }
}
