import fs from 'fs';
import path from 'path';

/**
 * The internal service secret, alone, in a directory of its own: `data/internal/internal-service-secret`.
 *
 * `data/secrets.json` holds every generated secret — the JWT signing key and the key stored credentials
 * are encrypted with — and `data/` beside it holds the database connection file. The admin and the
 * storefront need exactly ONE of those values, and they are the two web-facing containers, so they are
 * given this directory and nothing else of `data/`. The api writes it; nothing else ever does.
 *
 * Written only when the api GENERATED the secret (no environment value). A deployment that sets
 * `INTERNAL_SERVICE_SECRET` passes it to every service itself, and its secret is never put on disk here.
 */
export class InternalServiceSecretFile {
  /** The directory the admin and frontend mount read-only, relative to the data directory. */
  static readonly DIRECTORY = 'internal';
  static readonly FILE_NAME = 'internal-service-secret';

  static pathIn(dataDirectory: string): string {
    return path.join(dataDirectory, InternalServiceSecretFile.DIRECTORY, InternalServiceSecretFile.FILE_NAME);
  }

  /** The stored value, or '' when there is none or it cannot be read. */
  static read(dataDirectory: string): string {
    try {
      return fs.readFileSync(InternalServiceSecretFile.pathIn(dataDirectory), 'utf8').trim();
    } catch {
      return '';
    }
  }

  /**
   * Store `value` unless it is already what the file holds. Atomic (temporary file, then rename) and
   * readable by its owner only — the same `node` user every app process of the deployment runs as.
   */
  static write(dataDirectory: string, value: string): void {
    if (!value || InternalServiceSecretFile.read(dataDirectory) === value) return;

    const file = InternalServiceSecretFile.pathIn(dataDirectory);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${value}\n`, { mode: 0o600 });
    fs.chmodSync(temporary, 0o600);
    fs.renameSync(temporary, file);
  }
}
