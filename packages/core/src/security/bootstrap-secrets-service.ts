import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ProjectPaths } from '@core/config/paths';
import { InternalServiceSecretFile } from '@core/security/internal-service-secret-file';

/**
 * The secrets a deployment needs before it can start, generated once if nobody supplied them.
 *
 * These are the three an operator was asked to invent by hand: the JWT signing secret, the key the
 * settings store is encrypted with, and the shared secret the gateway authenticates to the api with.
 * Asking a person to type 32 random characters into a file before anything will start is the step
 * that ends an installation, and what they invent is usually worse than what a CSPRNG would.
 *
 * ENV ALWAYS WINS. A deployment that sets these keeps using exactly what it set, so nothing changes
 * on upgrade and an operator who manages secrets elsewhere is never second-guessed. Generation only
 * happens for a key nobody supplied.
 *
 * GENERATED ONCE, THEN NEVER AGAIN. They are written to the deployment's own data directory, which
 * is mounted in every topology precisely so its contents survive an image upgrade. Regenerating any
 * of them is not a small thing: a new JWT secret signs every existing session out, and a new
 * integration key makes every stored credential — SMTP passwords, payment keys — permanently
 * undecryptable. So the file is read before anything is created, written atomically, and never
 * rewritten for a key it already holds.
 */
export class BootstrapSecretsService {
  /** `SECRET_KEY` is the older name for the integration key; either one counts as supplied. */
  private static readonly ALIASES: Record<string, readonly string[]> = {
    INTEGRATION_SECRET_KEY: ['SECRET_KEY'],
  };

  private static readonly KEYS = ['JWT_SECRET', 'INTEGRATION_SECRET_KEY', 'INTERNAL_SERVICE_SECRET'] as const;
  private static readonly FILE_NAME = 'secrets.json';
  private static readonly INTERNAL_KEY = 'INTERNAL_SERVICE_SECRET';
  /** 64 hex characters — comfortably past the 32-character minimum production already enforces. */
  private static readonly BYTES = 32;

  /**
   * Fill in any secret the environment did not supply, and return which ones had to be created.
   *
   * Call this BEFORE anything reads a secret — before the production assertions, before the auth
   * manager, before the settings store is opened.
   *
   * `directory` defaults to the deployment's data directory and exists so a caller — a test — can
   * point it somewhere else without an environment variable being invented for the purpose.
   */
  static ensure(directory: string = ProjectPaths.getDataDir()): { generated: string[]; file: string; warnings: string[] } {
    const file = path.join(directory, BootstrapSecretsService.FILE_NAME);
    const stored = BootstrapSecretsService.read(file);
    const generated: string[] = [];
    // Read before the loop below puts a stored or generated value into the environment.
    const internalFromEnvironment = BootstrapSecretsService.suppliedByEnvironment(BootstrapSecretsService.INTERNAL_KEY);

    for (const key of BootstrapSecretsService.KEYS) {
      if (BootstrapSecretsService.suppliedByEnvironment(key)) continue;

      const existing = String(stored[key] || '').trim();
      if (existing) {
        process.env[key] = existing;
        continue;
      }

      const value = crypto.randomBytes(BootstrapSecretsService.BYTES).toString('hex');
      stored[key] = value;
      process.env[key] = value;
      generated.push(key);
    }

    if (generated.length) BootstrapSecretsService.write(file, stored);
    const warnings = internalFromEnvironment ? [] : BootstrapSecretsService.shareInternalSecret(directory);
    return { generated, file, warnings };
  }

  /**
   * Put a GENERATED internal secret where the admin and storefront can read it — on its own, never
   * `secrets.json` (see {@link InternalServiceSecretFile}). An environment value is left alone: the
   * deployment already hands it to every service. A failure does not stop the api; it is returned so
   * the boot log says why those two apps will report the secret as unavailable.
   */
  private static shareInternalSecret(directory: string): string[] {
    try {
      InternalServiceSecretFile.write(directory, String(process.env[BootstrapSecretsService.INTERNAL_KEY] || '').trim());
      return [];
    } catch (error) {
      return [`Could not write ${InternalServiceSecretFile.pathIn(directory)}: ${(error as Error)?.message || error}. The admin and frontend cannot verify the api's internal calls until it exists.`];
    }
  }

  /**
   * Adopt secrets another process already generated — READ ONLY, never creating any.
   *
   * The api owns generation; anything else that needs the same value (the gateway, which
   * authenticates to the api with `INTERNAL_SERVICE_SECRET`) reads the file the api wrote. Two
   * processes generating independently would each invent a different secret and never agree, so this
   * deliberately cannot create: a missing file means "not shared", and the caller behaves exactly as
   * it did when nobody set the variable.
   *
   * An environment value still wins, so a deployment that manages secrets itself is untouched.
   */
  static adopt(directory: string = ProjectPaths.getDataDir()): string[] {
    const stored = BootstrapSecretsService.read(path.join(directory, BootstrapSecretsService.FILE_NAME));
    const adopted: string[] = [];

    for (const key of BootstrapSecretsService.KEYS) {
      if (BootstrapSecretsService.suppliedByEnvironment(key)) continue;
      const value = String(stored[key] || '').trim();
      if (!value) continue;
      process.env[key] = value;
      adopted.push(key);
    }
    return adopted;
  }

  private static suppliedByEnvironment(key: string): boolean {
    const names = [key, ...(BootstrapSecretsService.ALIASES[key] || [])];
    return names.some((name) => String(process.env[name] || '').trim().length > 0);
  }

  /** A file that cannot be read is treated as absent — never as a reason to refuse to start. */
  private static read(file: string): Record<string, string> {
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {};
    } catch {
      return {};
    }
  }

  /**
   * Written through a temporary file and renamed, so a crash mid-write cannot leave a truncated file
   * that the next boot would read as "no secret" and regenerate over.
   */
  private static write(file: string, secrets: Record<string, string>): void {
    const directory = path.dirname(file);
    fs.mkdirSync(directory, { recursive: true });

    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(secrets, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temporary, file);
    // `mode` on write only applies when the file is created, so it is set again for the final name.
    fs.chmodSync(file, 0o600);
  }
}
