import { PoolClient } from 'pg';

/**
 * A pooled client a scope holds without using: the one the scope around it lent, or the one a scope inside
 * it has finished with. It still carries the binding it was last given, so whoever takes it binds it first
 * unless that binding is already their own.
 *
 * Kept for `IDLE_MS` at most, then handed back through the ordinary clear-then-release: a scope busy with
 * something else must not keep a connection another request is waiting for.
 */
export class IdleTenantClient {
  static readonly IDLE_MS = 50;
  private held: { client: PoolClient; binding: string } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly handBack: (client: PoolClient) => Promise<void>) {}

  /** Keeps `client`; false when one is already kept, and the caller hands it back itself. */
  keep(client: PoolClient, binding: string): boolean {
    if (this.held) return false;
    this.held = { client, binding };
    this.timer = setTimeout(() => { void this.giveBack(); }, IdleTenantClient.IDLE_MS);
    this.timer.unref?.();
    return true;
  }

  /** The kept client, taken exclusively, with the binding it still carries. */
  take(): { client: PoolClient; binding: string } | null {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const held = this.held;
    this.held = null;
    return held;
  }

  async giveBack(): Promise<void> {
    const held = this.take();
    if (held) await this.handBack(held.client);
  }
}
