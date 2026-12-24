/** One conversation in a {@link ChatThreadList}. */
export interface IChatThreadItem {
  id: string;
  title: string;
  /** A short line under the title: when it was, or what waits in it. */
  note?: string;
}
