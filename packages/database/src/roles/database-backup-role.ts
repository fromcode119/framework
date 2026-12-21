import { createHmac } from 'crypto';
import { DatabaseRole } from '@database/roles/database-role';

/**
 * The login backups read the database as: `<owner>_backup`, with SELECT on what the owner owns and
 * nothing else, allowed past row-level security (BYPASSRLS), because a dump that row-level security
 * thins is not a backup — and the schema owner cannot make one: the tables that FORCE row-level security
 * apply it to the owner.
 *
 * Its password is DERIVED from the owner's, so nothing new is stored anywhere: whoever holds the owner's
 * connection string can compute it, and the owner can already read its own tables in full (it can switch
 * row-level security off on them), so the role gives that holder nothing they did not have. A rotated
 * owner password rotates it at the next start, when bootstrap-roles sets it again.
 * It is created by `fromcode db bootstrap-roles`, from the privileged connection the app never holds;
 * where no such step runs (a managed database whose operator owns its roles) it does not exist, and a
 * backup says why it could not read every row.
 */
export class DatabaseBackupRole {
  static readonly SUFFIX = '_backup';
  private static readonly DERIVATION = 'fromcode:database-backup-role:v1';

  static of(owner: DatabaseRole): DatabaseRole {
    return new DatabaseRole(`${owner.name}${DatabaseBackupRole.SUFFIX}`, createHmac('sha256', owner.password).update(DatabaseBackupRole.DERIVATION).digest('hex'));
  }

  /** The owner's connection string, logged in as its backup role; `null` when it names no owner with a password. */
  static url(ownerUrl: string): string | null {
    const owner = DatabaseRole.fromConnectionUrl(ownerUrl);
    if (!owner || !owner.password) return null;
    const role = DatabaseBackupRole.of(owner);
    const url = new URL(ownerUrl);
    url.username = encodeURIComponent(role.name);
    url.password = encodeURIComponent(role.password);
    return url.toString();
  }
}
