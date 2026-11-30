/** Where a sign-up's owed workspace waits for its email to be proved: one platform meta row per account. */
export interface IPendingWorkspaceStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** Replaces the row's value only while it still holds `from`; false when another request changed it first. */
  swap(key: string, from: string, to: string): Promise<boolean>;
}
