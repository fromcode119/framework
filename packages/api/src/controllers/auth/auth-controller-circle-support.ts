import { Request, Response } from 'express';
import {
  CircleSessionService, CircleSignIn, CircleSignInConstants, CircleSignInDirectory, CircleSignInPaths, CoercionUtils, CookieConstants,
  LocalPathUtils, RequestContextUtils, SecretToken, SiteBaseUrl, ApplicationUrlUtils, SystemConstants, TenantRecord, TenantRegistryService, TenantResolverService,
} from '@fromcode119/core';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';
import { AuthControllerConsoleHandoff } from '@api/controllers/auth/auth-controller-console-handoff';
import { CircleLocalSession } from '@api/controllers/auth/circle/circle-local-session';

/**
 * What both directions of a circle's shared sign-in need: which circle a request is in, who is signed
 * in on this site, who may be carried across, and the redirects and cookies between hosts.
 *
 * Every address a visitor is sent to is built from a site record of the same circle plus a local path:
 * nothing in a request can name a host.
 */
export class AuthControllerCircleSupport extends AuthControllerConsoleHandoff {
  /** How long the one-time cookies of one round of redirects live. */
  protected static readonly ROUND_MS = 60_000;
  /** How long somebody on the common page has to sign in and still be sent back. */
  protected static readonly RETURN_MS = 10 * 60_000;
  private static readonly SKIP_MS = 20_000;

  protected get circleSessions(): CircleSessionService {
    return new CircleSessionService(this.db);
  }

  protected circleSignIn(): Promise<CircleSignIn | null> {
    const directory = new CircleSignInDirectory(this.db, new TenantRegistryService(this.db, TenantResolverService.shared(this.db)));
    return directory.forSite(String(RequestContextUtils.getTenantId() ?? '').trim());
  }

  protected returnPath(req: Request): string {
    return LocalPathUtils.safe(req.query?.[CircleSignInConstants.RETURN_PARAM]) || '/';
  }

  protected newNonce(): string {
    return SecretToken.mint();
  }

  /** The session this browser holds on THIS site, if the api still accepts it. */
  protected async localSession(req: Request, ctx: CircleSignIn): Promise<CircleLocalSession | null> {
    const token = CoercionUtils.toString(req.cookies?.[CookieConstants.CLIENT_AUTH_TOKEN]);
    if (!token) return null;
    try {
      const claims = await this.auth.verifyToken(token, { tenantId: ctx.site.id }) as unknown as { jti?: string; appSession?: boolean };
      if (claims.appSession) return null; // an app's sign-in is the app's: it signs nobody in to a sister site
      return await this.sessionByTokenId(CoercionUtils.toString(claims.jti));
    } catch {
      return null;
    }
  }

  /**
   * A session of this site that is no longer accepted (signed out elsewhere, expired) leaves the
   * browser, with the marker the page reads, so it stops showing somebody signed in. A cookie another
   * site of a shared parent domain wrote is that site's, and stays.
   */
  protected dropEndedSession(req: Request, res: Response, ctx: CircleSignIn): void {
    const token = CoercionUtils.toString(req.cookies?.[CookieConstants.CLIENT_AUTH_TOKEN]);
    const site = token ? CircleSignInPaths.siteOfToken(token) : '';
    if (site && site !== ctx.site.id) return;
    const options = this.getCookieOptions(req, true);
    this.clearCookieVariants(res, CookieConstants.CLIENT_AUTH_TOKEN, options, true);
    this.clearCookieVariants(res, CookieConstants.CLIENT_SESSION_MARKER, options, false);
  }

  protected async sessionByTokenId(tokenId: string): Promise<CircleLocalSession | null> {
    if (!tokenId) return null;
    const row = await this.db.findOne(SystemConstants.TABLE.SESSIONS, { tokenId });
    const expiresAt = new Date(row?.expires_at);
    if (!row || row.is_revoked || !(expiresAt > new Date())) return null;
    return new CircleLocalSession(CoercionUtils.toString(row.user_id), tokenId, CoercionUtils.toString(row.circle_session_id), expiresAt);
  }

  /**
   * The account, when it may be carried across the circle: the circle's own (never a console account,
   * whose sign-in stays on the host it was made on), active, and not held back by anything a password
   * sign-in would stop at.
   */
  protected async circleAccount(userId: string, ctx: CircleSignIn): Promise<any | null> {
    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: Number(userId) });
    if (!user || user.account_scope !== `circle:${ctx.circleId}`) return null;
    if ((await this.getUserAccountStatus(user.id)) !== AccountStatus.ACTIVE) return null;
    if ((await this.requiresEmailVerification(user.id)) || (await this.getForcePasswordReset(user.id))) return null;
    return user;
  }

  protected async siteAddress(site: TenantRecord, path: string, query: Record<string, string> = {}): Promise<string> {
    const base = await SiteBaseUrl.forSite(site.id, ApplicationUrlUtils.FRONTEND_APP);
    if (!base) throw new Error(`Site "${site.slug}" has no address to send a visitor to.`);
    const search = new URLSearchParams(query).toString();
    return `${base}${path}${search ? `${path.includes('?') ? '&' : '?'}${search}` : ''}`;
  }

  /** The address of one circle endpoint on `site`. */
  protected circleEndpoint(site: TenantRecord, route: string, query: Record<string, string>): Promise<string> {
    return this.siteAddress(site, CircleSignInConstants.apiPath(route), query);
  }

  /** A cookie of one host only, even where sites share a parent domain. */
  protected hostCookie(req: Request, maxAgeMs?: number): Record<string, any> {
    const options = { ...this.getCookieOptions(req, false, maxAgeMs), domain: undefined };
    if (maxAgeMs === undefined) delete options.maxAge;
    return options;
  }

  /**
   * The name of a cookie the api acts on. Over HTTPS it takes the `__Host-` prefix, which a browser
   * accepts only from the host itself: a script on a sibling subdomain cannot plant a one-time value
   * or a shared sign-in here.
   */
  protected trustedCookie(req: Request, name: string): string {
    return this.getCookieOptions(req, true).secure ? `__Host-${name}` : name;
  }

  protected setTrustedCookie(req: Request, res: Response, name: string, value: string, maxAgeMs: number): void {
    res.cookie(this.trustedCookie(req, name), value, this.hostCookie(req, maxAgeMs));
  }

  protected readTrustedCookie(req: Request, name: string): string {
    return CoercionUtils.toString(req.cookies?.[this.trustedCookie(req, name)]);
  }

  protected clearTrustedCookie(req: Request, res: Response, name: string): void {
    res.clearCookie(this.trustedCookie(req, name), this.hostCookie(req));
  }

  protected markSeen(req: Request, res: Response): void {
    res.cookie(CircleSignInConstants.SEEN_COOKIE, '1', this.hostCookie(req));
  }

  protected markLinked(req: Request, res: Response): void {
    res.cookie(CircleSignInConstants.LINKED_COOKIE, '1', this.hostCookie(req));
  }

  /** Sends the visitor to a page of this site, which then is not sent away again at once. */
  protected backTo(req: Request, res: Response, path: string): void {
    const safe = LocalPathUtils.safe(path) || '/';
    res.cookie(CircleSignInConstants.SKIP_COOKIE, safe, this.hostCookie(req, AuthControllerCircleSupport.SKIP_MS));
    res.redirect(303, safe);
  }

  protected signInPathOnly(path: string): string {
    return CircleSignInPaths.isSignInPage(path) ? path.split(/[?#]/)[0] : '/';
  }
}
