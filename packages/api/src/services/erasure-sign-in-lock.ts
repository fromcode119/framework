import { SystemConstants } from '@fromcode119/core';

/**
 * Ends password sign-in for an account whose owner asked to be gone: the self-delete does it, and so
 * does the replay of that self-delete on a restored backup. Here and not in core because hashing is the
 * auth manager's business.
 */
export class ErasureSignInLock {
  static async lock(
    db: any,
    auth: { hashPassword(password: string): Promise<string> },
    userId: number | string,
  ): Promise<void> {
    const password = await auth.hashPassword(`deleted-${userId}-${Math.random().toString(36).slice(2)}`);
    await db.update(SystemConstants.TABLE.USERS, { id: userId }, { password, updatedAt: new Date() });
  }
}
