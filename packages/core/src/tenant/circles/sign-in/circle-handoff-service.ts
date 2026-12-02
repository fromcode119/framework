import { randomUUID } from 'crypto';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { SystemConstants } from '@core/constants/system.constants';
import { SitePreviewToken } from '@core/tenant/preview/site-preview-token';
import { CircleHandoff } from '@core/tenant/circles/sign-in/circle-handoff';

/**
 * One-time codes between the hosts of a circle. A code is for ONE site, lives a minute, works once,
 * and only in the browser that holds the matching one-time value in a cookie of the receiving host —
 * so a code in a link sent to somebody else signs nobody in.
 */
export class CircleHandoffService {
  static readonly TTL_MS = 60_000;

  private static readonly ISSUED = 'issued';
  private static readonly SPENT = 'spent';

  constructor(private readonly db: any) {}

  async mint(input: { siteId: string; userId: string; nonce: string; circleSessionId?: string; sourceTokenId?: string }): Promise<string> {
    await this.prune();
    const code = SitePreviewToken.mint();
    await this.db.insert(SystemConstants.TABLE.CIRCLE_HANDOFFS, {
      id: randomUUID(),
      code_hash: SitePreviewToken.hash(code),
      nonce_hash: SitePreviewToken.hash(input.nonce),
      site_id: input.siteId,
      user_id: input.userId,
      circle_session_id: input.circleSessionId ?? null,
      source_token_id: input.sourceTokenId ?? null,
      state: CircleHandoffService.ISSUED,
      expires_at: new Date(Date.now() + CircleHandoffService.TTL_MS),
    });
    return code;
  }

  /** What the code carries, or null: unknown, expired, spent, for another site, or another browser. */
  async spend(code: unknown, siteId: string, nonce: unknown): Promise<CircleHandoff | null> {
    const codeHash = SitePreviewToken.hash(code);
    const nonceHash = SitePreviewToken.hash(nonce);
    if (!codeHash || !nonceHash) return null;
    const row = await this.db.findOne(SystemConstants.TABLE.CIRCLE_HANDOFFS, { code_hash: codeHash });
    if (!row) return null;
    // The unspent state is part of the filter: of two requests carrying one code, one updates a row.
    const spent = await this.db.update(
      SystemConstants.TABLE.CIRCLE_HANDOFFS,
      { id: row.id, state: CircleHandoffService.ISSUED },
      { state: CircleHandoffService.SPENT },
    );
    // Spent by being presented, accepted or not: a code that arrived anywhere wrong is finished.
    const accepted = Boolean(spent) && CoercionUtils.toString(row.site_id) === siteId
      && CoercionUtils.toString(row.nonce_hash) === nonceHash && new Date(row.expires_at as string) > new Date();
    return accepted ? CircleHandoff.from(row) : null;
  }

  private async prune(): Promise<void> {
    const rows: Array<Record<string, unknown>> = await this.db.find(SystemConstants.TABLE.CIRCLE_HANDOFFS, {});
    for (const row of rows ?? []) {
      if (new Date(row.expires_at as string) <= new Date()) await this.db.delete(SystemConstants.TABLE.CIRCLE_HANDOFFS, { id: row.id });
    }
  }
}
