import { randomUUID } from 'crypto';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { SystemConstants } from '@core/constants/system.constants';
import { SitePreviewToken } from '@core/tenant/preview/site-preview-token';
import { CircleSession } from '@core/tenant/circles/sign-in/circle-session';

/**
 * The shared sign-in of a circle: one row per browser that signed in, with each of that browser's site
 * sessions pointing at it.
 *
 * It is over as soon as ANY of those site sessions is ended, however it was ended — signing out, an
 * administrator ending it, a new password — and when none is left, as after a removed account. Every one of those already revokes or
 * deletes session rows, so nothing else has to remember that a circle exists.
 */
export class CircleSessionService {
  constructor(private readonly db: any) {}

  /** A new shared sign-in. The token goes in the sign-in site's cookie; only its hash is stored. */
  async open(circleId: string, userId: string, expiresAt: Date): Promise<{ session: CircleSession; token: string }> {
    await this.prune();
    const token = SitePreviewToken.mint();
    const id = randomUUID();
    await this.db.insert(SystemConstants.TABLE.CIRCLE_SESSIONS, {
      id, circle_id: circleId, user_id: userId, token_hash: SitePreviewToken.hash(token), expires_at: expiresAt, created_at: new Date(),
    });
    return { session: new CircleSession(id, circleId, userId, expiresAt), token };
  }

  /** The live sign-in a cookie names, or null. */
  async findByToken(token: unknown): Promise<CircleSession | null> {
    const hash = SitePreviewToken.hash(token);
    if (!hash) return null;
    return this.live(await this.db.findOne(SystemConstants.TABLE.CIRCLE_SESSIONS, { token_hash: hash }));
  }

  async find(id: string): Promise<CircleSession | null> {
    if (!id) return null;
    return this.live(await this.db.findOne(SystemConstants.TABLE.CIRCLE_SESSIONS, { id }));
  }

  /** Hangs an existing site session from the shared sign-in. */
  async link(session: CircleSession, tokenId: string): Promise<void> {
    await this.db.update(SystemConstants.TABLE.SESSIONS, { token_id: tokenId }, { circle_session_id: session.id });
  }

  /** The shared sign-in lasts as long as the newest session hanging from it. */
  async extend(session: CircleSession, expiresAt: Date): Promise<void> {
    if (expiresAt <= session.expiresAt) return;
    await this.db.update(SystemConstants.TABLE.CIRCLE_SESSIONS, { id: session.id }, { expires_at: expiresAt });
  }

  /** Ends it: every site session hanging from it stops being accepted. */
  async end(id: string): Promise<void> {
    await this.db.delete(SystemConstants.TABLE.CIRCLE_SESSIONS, { id });
  }

  /** A circle that is gone takes its shared sign-ins with it; each site's own sessions live on. */
  async removeCircle(circleId: string): Promise<void> {
    const rows: Array<Record<string, unknown>> = await this.db.find(SystemConstants.TABLE.CIRCLE_SESSIONS, { where: { circle_id: circleId } });
    for (const row of rows ?? []) {
      const id = CoercionUtils.toString(row.id);
      await this.db.update(SystemConstants.TABLE.SESSIONS, { circle_session_id: id }, { circle_session_id: null });
      await this.end(id);
    }
  }

  private async live(row: Record<string, unknown> | null): Promise<CircleSession | null> {
    if (!row) return null;
    const session = CircleSession.from(row);
    if (session.expiresAt <= new Date()) return null;
    const linked: Array<Record<string, unknown>> = await this.db.find(SystemConstants.TABLE.SESSIONS, { where: { circle_session_id: session.id } });
    if (linked?.length && !linked.some((entry) => Boolean(entry.is_revoked ?? entry.isRevoked))) return session;
    // Over for good, whatever later happens to the revoked row.
    await this.end(session.id);
    return null;
  }

  private async prune(): Promise<void> {
    const rows: Array<Record<string, unknown>> = await this.db.find(SystemConstants.TABLE.CIRCLE_SESSIONS, {});
    for (const row of rows ?? []) {
      if (CircleSession.from(row).expiresAt <= new Date()) await this.end(CoercionUtils.toString(row.id));
    }
  }
}
