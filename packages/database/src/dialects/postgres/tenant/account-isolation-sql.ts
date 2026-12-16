/**
 * The Postgres half of account scopes: uniqueness per scope, the default a new account gets, and the
 * row-level policy that keeps a site's connection to the accounts that belong on that site.
 */
export class AccountIsolationSql {
  static statements(): string[] {
    const mine = 'account_scope = (SELECT fc_account_scope())';
    const platformAdmin = "account_scope = 'console' AND is_platform_admin";
    // A member of this site who is either a console account working here, or the person this WORKSPACE
    // was sold to — whose account belongs to the site that sold it, and to no other site.
    const memberHere = 'EXISTS (SELECT 1 FROM _system_tenant_memberships m '
      + 'WHERE m.user_id = users.id::text AND m.tenant_id = (SELECT fc_bound_tenant()))';
    const fromHereOrSeller = "(account_scope = 'console' OR account_scope = (SELECT fc_workspace_seller_scope()))";
    const predicate = `(SELECT fc_unbound()) OR ${mine} OR (${platformAdmin}) OR (${fromHereOrSeller} AND ${memberHere})`;
    return [
      // The old platform-wide rules, whatever name they were made under: a constraint or a bare index.
      `DO $$ DECLARE r record; BEGIN
         FOR r IN SELECT i.relname AS index_name, c.conname AS constraint_name
           FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid
           JOIN pg_attribute a ON a.attrelid = x.indrelid AND a.attnum = x.indkey[0]
           LEFT JOIN pg_constraint c ON c.conindid = x.indexrelid
           WHERE x.indrelid = 'users'::regclass AND x.indisunique AND NOT x.indisprimary
             AND x.indnatts = 1 AND a.attname IN ('email', 'username')
         LOOP
           IF r.constraint_name IS NOT NULL THEN EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', r.constraint_name);
           ELSE EXECUTE format('DROP INDEX %I', r.index_name); END IF;
         END LOOP;
       END $$`,
      'CREATE UNIQUE INDEX IF NOT EXISTS users_scope_email_key ON users (account_scope, email)',
      'CREATE UNIQUE INDEX IF NOT EXISTS users_scope_username_key ON users (account_scope, username)',
      `CREATE OR REPLACE FUNCTION fc_account_scope() RETURNS text LANGUAGE sql STABLE AS $f$
         SELECT CASE WHEN coalesce(t.circle_id, '') <> '' THEN 'circle:' || t.circle_id ELSE 'site:' || t.id END
         FROM _system_tenants t WHERE t.id = fc_bound_tenant()
       $f$`,
      // The account scope of the site that sold the bound workspace (`workspace_sale`), or NULL.
      `CREATE OR REPLACE FUNCTION fc_workspace_seller_scope() RETURNS text LANGUAGE sql STABLE AS $f$
         SELECT CASE WHEN coalesce(t.circle_id, '') <> '' THEN 'circle:' || t.circle_id ELSE 'site:' || t.id END
         FROM _system_tenants t
         WHERE t.id = (SELECT s.value::jsonb ->> 'sellerSiteId' FROM _system_meta s
                       WHERE s.key = 'workspace_sale' AND s.tenant_id = fc_bound_tenant() LIMIT 1)
       $f$`,
      "ALTER TABLE users ALTER COLUMN account_scope SET DEFAULT coalesce(fc_account_scope(), 'console')",
      'ALTER TABLE users ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE users FORCE ROW LEVEL SECURITY',
      'DROP POLICY IF EXISTS users_account_scope ON users',
      `CREATE POLICY users_account_scope ON users USING (${predicate}) WITH CHECK (${predicate})`,
    ];
  }
}
