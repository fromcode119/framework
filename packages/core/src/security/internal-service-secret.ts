import { ProjectPaths } from '@core/config/paths';
import { InternalServiceAuth } from '@core/security/internal-service-auth';
import { InternalServiceSecretFile } from '@core/security/internal-service-secret-file';

/**
 * Where a RECEIVING app — the admin, the storefront — gets the internal secret: the environment
 * first, otherwise the single file the api shares it through.
 *
 * An install that sets no `INTERNAL_SERVICE_SECRET` still has one: the api generates it on first boot
 * and then calls the other two apps with it. Those apps only ever read the environment, so they held no
 * secret, rejected every internal call with 403, and the console's restart buttons and server-rendering
 * report failed while the api believed everything was configured. The api now also writes that one value
 * to {@link InternalServiceSecretFile}, whose directory is all these apps are given of `data/`.
 *
 * Server-only (it reads the filesystem). {@link InternalServiceAuth} stays the browser-safe half that
 * compares values; this only makes sure the value is in the environment before it is compared.
 *
 * Resolved on each call until found, not once at startup: compose starts these apps when the api's
 * CONTAINER starts, not when it has written the file, so on a first boot the file is often not there
 * yet. Once adopted the value sits in the environment and the file is never read again.
 */
export class InternalServiceSecret {
  /** True when this process holds a secret afterwards. Never generates one, and never logs it. */
  static resolve(dataDirectory: string = ProjectPaths.getDataDir()): boolean {
    if (InternalServiceAuth.isConfigured()) return true;
    const shared = InternalServiceSecretFile.read(dataDirectory);
    if (shared) process.env[InternalServiceAuth.ENV_KEY] = shared;
    return InternalServiceAuth.isConfigured();
  }
}
