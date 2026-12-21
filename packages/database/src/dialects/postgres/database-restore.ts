import fs from 'fs';
import zlib from 'zlib';
import { spawn } from 'child_process';

/**
 * Plays a `pg_dump` file back into the database with `psql`, as ONE transaction that stops at the first
 * error: either the whole dump is in, or nothing changed. The dump drops each object before creating it
 * (`--clean --if-exists`), which is what lets it replace the tables it came from.
 *
 * The password travels in `PGPASSWORD`, never on the command line, and is taken out of any message.
 */
export class PostgresDatabaseRestore {
  static run(connection: string, password: string, dumpPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn('psql', [`--dbname=${connection}`, '--no-psqlrc', '--quiet', '--single-transaction', '--set=ON_ERROR_STOP=1'], {
        env: { ...process.env, PGPASSWORD: password },
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      let said = '';
      child.stderr.on('data', (chunk) => { if (said.length < 4000) said += String(chunk); });
      const input = fs.createReadStream(dumpPath);
      const stream = dumpPath.endsWith('.gz') ? input.pipe(zlib.createGunzip()) : input;
      stream.on('error', (error: Error) => {
        child.kill();
        reject(error);
      });
      child.stdin.on('error', () => undefined);
      stream.pipe(child.stdin);
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) return resolve();
        reject(new Error(`The database was not restored, and nothing in it changed: ${PostgresDatabaseRestore.reason(said, password)}`));
      });
    });
  }

  /** The first error line psql wrote, with the password taken out. */
  private static reason(said: string, password: string): string {
    const lines = said.split('\n').map((line) => line.trim()).filter(Boolean);
    const line = lines.find((text) => text.includes('ERROR')) || lines[0] || 'psql stopped without saying why';
    return [password, encodeURIComponent(password)].filter(Boolean).reduce((text, secret) => text.split(secret).join('***'), line);
  }
}
