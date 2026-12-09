/** What `next/server` offers besides the request and response classes. */
export class DirectServerFunctions {
  /** Next's `connection()` marks a page dynamic. Every request here is served fresh, so there is nothing to mark. */
  static connection(): Promise<void> {
    return Promise.resolve();
  }
}
