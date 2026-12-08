import { CoercionUtils } from '@fromcode119/core';

/**
 * Which outside app a key was issued to through the consent page: the name it claimed and a short
 * fingerprint of its registration (`OAuthClient.ref`). Stored on the key row and its list entry.
 */
export class McpTokenClient {
  constructor(readonly name: string, readonly ref: string) {}

  static from(value: unknown): McpTokenClient | null {
    const data = value as { name?: unknown; ref?: unknown } | null | undefined;
    const ref = CoercionUtils.toString(data?.ref);
    return ref ? new McpTokenClient(CoercionUtils.toString(data?.name), ref) : null;
  }

  toJSON(): { name: string; ref: string } {
    return { name: this.name, ref: this.ref };
  }
}
