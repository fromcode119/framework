/**
 * One erasure, as it is kept to be applied again to a restored backup. Ids, dates and strategy names
 * only: nothing here says who the person was.
 */
export interface IErasureRecord {
  id: string;
  erasedAt: string;
  /** The site the erasure was made on; null on a deployment without sites. */
  tenantId: string | null;
  userId: string | null;
  /** When that account was created. A restored database may hand the same id to a different person. */
  accountCreatedAt: string | null;
  persons: { id: string; createdAt: string | null }[];
  /** `slug:dataset` → the strategy that ran. */
  strategies: Record<string, string>;
  /** The account's password was locked as well (the person deleted their own account). */
  signInLocked: boolean;
}
