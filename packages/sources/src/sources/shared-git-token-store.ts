import { SystemConstants } from '@fromcode119/core';
import { BuildSourceSecretService } from '@sources/sources/build-source-secret-service';

/**
 * The one repository token every source without a token of its own is read with.
 *
 * Every source used to need its own copy, so adding a repository meant pasting the same token again
 * and replacing an expired one meant pasting it once per source. A source's own token still wins:
 * a repository in somebody else's account needs a credential that is not ours.
 *
 * Encrypted at rest, and never returned: the admin is told only whether one is stored. The row is the
 * platform's (`tenant_id` NULL), so it is read and written under `withPlatformAdmin`, and the column
 * is named in the filter because a tenant's connection can see platform rows too.
 */
export class SharedGitTokenStore {
  private static readonly TABLE = SystemConstants.TABLE.META;
  private static readonly FILTER = { key: SystemConstants.META_KEY.SOURCES_SHARED_GIT_TOKEN, tenant_id: null };

  constructor(
    private readonly db: any,
    private readonly secrets: BuildSourceSecretService,
  ) {}

  /** Whether a token is stored. Never decrypts, so a rotated key cannot take the screen down. */
  async isStored(): Promise<boolean> {
    return Boolean(await this.ciphertext());
  }

  /** The token itself, for the code about to hand it to git. Empty when none is stored. */
  async read(): Promise<string> {
    return this.secrets.decrypt(await this.ciphertext());
  }

  /** Stores the token encrypted. Refused when this installation cannot encrypt. */
  async write(token: string): Promise<void> {
    await this.save(this.secrets.encrypt(token));
  }

  async clear(): Promise<void> {
    await this.save('');
  }

  private async ciphertext(): Promise<string> {
    return this.db.withPlatformAdmin(async () => {
      const row = await this.db.findOne(SharedGitTokenStore.TABLE, SharedGitTokenStore.FILTER);
      return String(row?.value ?? '').trim();
    });
  }

  private async save(value: string): Promise<void> {
    await this.db.withPlatformAdmin(async () => {
      const existing = await this.db.findOne(SharedGitTokenStore.TABLE, SharedGitTokenStore.FILTER);
      if (existing) {
        await this.db.update(SharedGitTokenStore.TABLE, SharedGitTokenStore.FILTER, { value, updated_at: new Date() });
        return;
      }
      await this.db.insert(SharedGitTokenStore.TABLE, { ...SharedGitTokenStore.FILTER, value });
    });
  }
}
