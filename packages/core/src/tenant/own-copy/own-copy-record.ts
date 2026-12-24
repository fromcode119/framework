import { createHash, randomBytes } from 'crypto';
import path from 'path';
import { SystemConstants } from '@core/constants/system.constants';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { IOwnCopyState } from '@core/tenant/own-copy/interfaces/own-copy-state.interface';
import { OwnCopyStatus } from '@core/tenant/own-copy/own-copy-status';

/**
 * The one row that says how far a workspace's own copy is, in the workspace's own meta scope.
 *
 * It also holds the download key: a fresh one is made each time the page is opened, only its hash is kept,
 * and it stops working after an hour — a link found in somebody's browser history opens nothing.
 */
export class OwnCopyRecord {
  static readonly KEY = 'own_copy';
  static readonly LINK_MS = 3_600_000;

  constructor(private readonly db: any, private readonly workspaceId: string) {} // eslint-disable-line @typescript-eslint/no-explicit-any

  async state(): Promise<IOwnCopyState> {
    const stored = await this.read();
    return {
      status: OwnCopyStatus.resolve(stored.status), host: CoercionUtils.toString(stored.host),
      askedAt: CoercionUtils.toString(stored.askedAt), readyAt: CoercionUtils.toString(stored.readyAt), bytes: CoercionUtils.toNumber(stored.bytes, 0),
      updatesOnly: CoercionUtils.toBoolean(stored.updatesOnly, false),
    };
  }

  async write(patch: Record<string, unknown>): Promise<void> {
    const value = JSON.stringify({ ...(await this.read()), ...patch });
    await this.db.withTenant(this.workspaceId, async () => {
      const table = SystemConstants.TABLE.META;
      if (await this.db.findOne(table, { key: OwnCopyRecord.KEY })) await this.db.update(table, { key: OwnCopyRecord.KEY }, { value, updated_at: new Date() });
      else await this.db.insert(table, { key: OwnCopyRecord.KEY, value, updated_at: new Date() });
    });
  }

  /** A new download key; the one before it stops working. */
  async openLink(now = Date.now()): Promise<string> {
    const key = randomBytes(32).toString('base64url');
    await this.write({ linkHash: OwnCopyRecord.hash(key), linkUntil: now + OwnCopyRecord.LINK_MS });
    return key;
  }

  /** The package's file name for a key that is right and still in time, else null. */
  async fileFor(key: string, now = Date.now()): Promise<string | null> {
    const stored = await this.read();
    const known = CoercionUtils.toString(stored.linkHash);
    if (!key || !known || known !== OwnCopyRecord.hash(key) || CoercionUtils.toNumber(stored.linkUntil, 0) < now) return null;
    return OwnCopyStatus.resolve(stored.status) === OwnCopyStatus.READY ? OwnCopyRecord.fileName(stored.file) || null : null;
  }

  /** The finished package's file name; '' while there is none. */
  async file(): Promise<string> {
    return OwnCopyRecord.fileName((await this.read()).file);
  }

  private async read(): Promise<Record<string, unknown>> {
    const row = await this.db.withTenant(this.workspaceId, () => this.db.findOne(SystemConstants.TABLE.META, { key: OwnCopyRecord.KEY }));
    try {
      return CoercionUtils.toObject(row?.value ? JSON.parse(String(row.value)) : {});
    } catch {
      return {};
    }
  }

  /** A name in the workspace's own folder, never a path: this row can be written by more than the platform. */
  private static fileName(value: unknown): string {
    const name = path.basename(CoercionUtils.toString(value));
    return name === '.' || name === '..' ? '' : name;
  }

  private static hash(key: string): string {
    return createHash('sha256').update(key).digest('hex');
  }
}
