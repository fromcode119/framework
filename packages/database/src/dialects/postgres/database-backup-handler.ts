import fs from 'fs';
import zlib from 'zlib';
import readline from 'readline';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { IDatabaseBackupContext } from '@database/dialects/interfaces/database-backup-context.interface';
import { IDatabaseBackupHandler } from '@database/dialects/interfaces/database-backup-handler.interface';
import { PostgresDatabaseRestore } from '@database/dialects/postgres/database-restore';
import { DatabaseBackupRole } from '@database/roles/database-backup-role';

/**
 * A PostgreSQL backup through the server's own `pg_dump`.
 *
 * - **The password never reaches the command line or a log.** It used to be part of one shell string
 *   (`pg_dump "<url>" > file`): readable in `ps` for the length of the dump, parsed by the shell first,
 *   and printed whole in the error message whenever the dump failed. It now travels in `PGPASSWORD`,
 *   the connection string is passed without it, and `execFile` hands the arguments to the process
 *   untouched.
 * - **One table the connecting role cannot read does not cost the whole dump.** `pg_dump` locks every
 *   table before it writes anything, so a single table made by hand under another role refused the
 *   lot. Such relations are left out and each one is named in a warning.
 * - **The dump is written compressed** (`.sql.gz`, plain SQL inside). Uncompressed it was ten times the
 *   size, and five kept copies took as much disk as the rest of the server.
 * - **Row-level security never thins the dump silently.** `--enable-row-security` would make `pg_dump`
 *   succeed while writing only the rows the role may see. Instead the role is asked first: when RLS
 *   applies to it on any table, no dump is attempted and the backup fails naming the role and tables.
 * - **A written dump is read back.** It must be gzip-complete, end with pg_dump's closing marker and
 *   hold a `CREATE TABLE` for every table the server has (bar the ones reported as left out).
 * - **A dump that still fails says why.** The first line `pg_dump` wrote is reported, so the backup
 *   screen shows the cause instead of "no snapshot available".
 */
export class PostgresDatabaseBackupHandler implements IDatabaseBackupHandler {
  private static readonly execFileAsync = promisify(execFile);

  /** Tables, partitioned tables, sequences and materialised views the connecting role may not read. */
  private static readonly UNREADABLE_SQL = `
    SELECT format('%I.%I', n.nspname, c.relname)
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p', 'S', 'm')
      AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\\_%'
      AND NOT has_table_privilege(c.oid, 'SELECT')
    ORDER BY 1`;

  /** Tables the connecting role would see only in part: RLS is on and neither bypass nor ownership lifts it. */
  private static readonly RLS_SQL = `
    SELECT format('%I.%I', n.nspname, c.relname)
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p') AND c.relrowsecurity
      AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\\_%'
      AND NOT COALESCE((SELECT r.rolsuper OR r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user), false)
      AND (c.relforcerowsecurity OR NOT pg_has_role(current_user, c.relowner, 'MEMBER'))
    ORDER BY 1`;

  /** Every table a complete dump must create. */
  private static readonly TABLES_SQL = `
    SELECT format('%I.%I', n.nspname, c.relname)
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p') AND NOT c.relispartition
      AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\\_%'
    ORDER BY 1`;

  readonly dialect = 'postgres';

  async createBackup(dbUrl: string, context: IDatabaseBackupContext): Promise<string | null> {
    const target = PostgresDatabaseBackupHandler.parse(await PostgresDatabaseBackupHandler.dumpUrl(dbUrl));
    if (!target) {
      console.error('[BackupService] PostgreSQL dump skipped: the connection string could not be read.');
      context.warnings?.push('The database was not backed up: its connection string could not be read.');
      return null;
    }

    const dumpPath = path.join(context.backupsPath, `db-dump-${context.timestamp}.sql.gz`);
    const options = { env: { ...process.env, PGPASSWORD: target.password }, maxBuffer: 1024 * 1024 * 64 };
    const unreadable = await PostgresDatabaseBackupHandler.unreadableRelations(target.connection, options);

    const restricted = await PostgresDatabaseBackupHandler.query(target.connection, PostgresDatabaseBackupHandler.RLS_SQL, options);
    if (restricted.length) {
      const reason = `row-level security applies to the backup role on ${restricted.length} table${restricted.length === 1 ? '' : 's'} (${restricted.slice(0, 5).join(', ')}${restricted.length > 5 ? ', …' : ''}), so a dump would be incomplete. Backups read through the deployment's backup role, which "fromcode db bootstrap-roles" creates from a privileged connection at start; this database has none. Create it that way, or set DATABASE_MIGRATION_URL to a role with BYPASSRLS.`;
      console.error(`[BackupService] PostgreSQL dump failed: ${reason}`);
      context.warnings?.push(`The database was not backed up: ${reason}`);
      return null;
    }

    try {
      await PostgresDatabaseBackupHandler.execFileAsync('pg_dump', [
        `--dbname=${target.connection}`,
        `--file=${dumpPath}`,
        // Plain SQL, gzip-compressed: a tenth of the size, and still restored with `gunzip -c | psql`.
        '--compress=6',
        // Each object is dropped before it is created again, so the dump restores onto the database it
        // came from (in one transaction, see `restoreBackup`) and not only onto an empty one.
        '--clean',
        '--if-exists',
        ...unreadable.map((relation) => `--exclude-table=${relation}`),
      ], options);
    } catch (error: any) {
      // What pg_dump wrote before it stopped is not a backup, and must not be kept as one.
      fs.rmSync(dumpPath, { force: true });
      const reason = PostgresDatabaseBackupHandler.reason(error, target.password);
      console.error(`[BackupService] PostgreSQL dump failed: ${reason}`);
      context.warnings?.push(`The database was not backed up: ${reason}`);
      return null;
    }

    const expected = (await PostgresDatabaseBackupHandler.query(target.connection, PostgresDatabaseBackupHandler.TABLES_SQL, options))
      .filter((table) => !unreadable.includes(table));
    const problem = await PostgresDatabaseBackupHandler.verify(dumpPath, expected);
    if (problem) {
      fs.rmSync(dumpPath, { force: true });
      console.error(`[BackupService] PostgreSQL dump failed verification: ${problem}`);
      context.warnings?.push(`The database was not backed up: the dump failed its check (${problem}).`);
      return null;
    }

    if (unreadable.length) {
      const message = `The database backup leaves out ${unreadable.length === 1 ? 'a table' : 'tables'} the backup's database login may not read (another role owns them): ${unreadable.join(', ')}.`;
      console.warn(`[BackupService] ${message}`);
      context.warnings?.push(message);
    }
    return dumpPath;
  }

  /**
   * The connection the dump reads through: the deployment's backup role ({@link DatabaseBackupRole}) when
   * the database has one, so row-level security cannot thin the dump; otherwise `dbUrl` itself, whose
   * limits the RLS check below then states.
   */
  private static async dumpUrl(dbUrl: string): Promise<string> {
    const backupUrl = DatabaseBackupRole.url(dbUrl);
    const owner = PostgresDatabaseBackupHandler.parse(dbUrl);
    if (!backupUrl || !owner) return dbUrl;
    const name = decodeURIComponent(new URL(backupUrl).username);
    const found = await PostgresDatabaseBackupHandler.query(owner.connection, `SELECT 1 FROM pg_roles WHERE rolname = '${name.replace(/'/g, "''")}' AND rolbypassrls`, { env: { ...process.env, PGPASSWORD: owner.password } });
    return found.length ? backupUrl : dbUrl;
  }

  async restoreBackup(dbUrl: string, dumpPath: string): Promise<void> {
    const target = PostgresDatabaseBackupHandler.parse(dbUrl);
    if (!target) throw new Error('The database was not restored: its connection string could not be read.');
    await PostgresDatabaseRestore.run(target.connection, target.password, dumpPath);
  }

  /** One column of rows from the server. An unanswerable question gives an empty list. */
  private static async query(connection: string, sql: string, options: Record<string, unknown>): Promise<string[]> {
    try {
      const { stdout } = await PostgresDatabaseBackupHandler.execFileAsync('psql', [
        `--dbname=${connection}`, '--no-psqlrc', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1', `--command=${sql}`,
      ], options);
      return String(stdout || '').split('\n').map((line) => line.trim()).filter(Boolean);
    } catch {
      return [];
    }
  }

  /** Reads the dump back. Answers what is wrong with it, or null when it holds every expected table. */
  private static async verify(dumpPath: string, expected: string[]): Promise<string | null> {
    const created = new Set<string>();
    let complete = false;
    try {
      const lines = readline.createInterface({ input: fs.createReadStream(dumpPath).pipe(zlib.createGunzip()), crlfDelay: Infinity });
      for await (const line of lines) {
        if (line.startsWith('CREATE TABLE ')) created.add(line.slice(13).replace(/ \($/, '').replace(/"/g, '').trim());
        else if (line.startsWith('-- PostgreSQL database dump complete')) complete = true;
      }
    } catch (error: any) {
      return `it could not be read back: ${String(error?.message || error)}`;
    }
    if (!complete) return 'it does not end with pg_dump\'s completion marker';
    const normalised = new Set(Array.from(created).map((name) => name.toLowerCase()));
    const missing = expected.filter((table) => !normalised.has(table.replace(/"/g, '').toLowerCase()));
    return missing.length ? `${missing.length} table${missing.length === 1 ? ' is' : 's are'} missing: ${missing.slice(0, 5).join(', ')}` : null;
  }

  /** Asked of the server before the dump. If it cannot be asked, the dump runs with nothing left out. */
  private static async unreadableRelations(connection: string, options: Record<string, unknown>): Promise<string[]> {
    try {
      const { stdout } = await PostgresDatabaseBackupHandler.execFileAsync('psql', [
        `--dbname=${connection}`, '--no-psqlrc', '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1',
        `--command=${PostgresDatabaseBackupHandler.UNREADABLE_SQL}`,
      ], options);
      return String(stdout || '').split('\n').map((line) => line.trim()).filter(Boolean);
    } catch {
      return [];
    }
  }

  /** The connection string without its password, and the password on its own. */
  private static parse(dbUrl: string): { connection: string; password: string } | null {
    try {
      const url = new URL(String(dbUrl || '').trim());
      const password = decodeURIComponent(url.password || '');
      url.password = '';
      return { connection: url.toString(), password };
    } catch {
      return null;
    }
  }

  /** What `pg_dump` itself said, first line only, with the password taken out wherever it appears. */
  private static reason(error: any, password: string): string {
    const said = String(error?.stderr || error?.message || error).split('\n').map((line) => line.trim()).find(Boolean) || 'pg_dump failed';
    const secrets = [password, encodeURIComponent(password)].filter(Boolean);
    return secrets.reduce((text, secret) => text.split(secret).join('***'), said);
  }
}
