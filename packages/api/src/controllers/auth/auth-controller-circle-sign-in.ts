import { Request, Response } from 'express';
import { AccountScope, CircleHandoffService, CircleSession, CircleSignIn, CircleSignInConstants, CircleSignInPaths, CoercionUtils, NetworkAddressUtils, TenantRecord } from '@fromcode119/core';
import { AuthControllerCirclePublish } from '@api/controllers/auth/auth-controller-circle-publish';
import { WorkspaceAccessDeniedError } from '@api/services/request/workspace-access-denied-error';

/**
 * Recognising on one site of a circle somebody who signed in on another. The storefront sends a
 * visitor to `go`; every path through ends on the page they asked for, signed in or not.
 *
 * `go` decides from this site's own session; `who` answers on the sign-in site with a one-time code
 * for the asking site; `finish` spends it there. The code only works in the browser holding the
 * one-time value `go` put in a cookie, so a link carrying one signs nobody else in.
 */
export class AuthControllerCircleSignIn extends AuthControllerCirclePublish {
  async circleGo(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const returnTo = this.returnPath(req);
    const ctx = await this.circleSignIn();
    if (!ctx) return this.backTo(req, res, returnTo);
    this.markSeen(req, res);
    const local = await this.localSession(req, ctx);
    if (local) return local.circleSessionId ? this.backTo(req, res, returnTo) : this.publishToCircle(req, res, ctx, local, returnTo);
    this.dropEndedSession(req, res, ctx);
    if (ctx.isHub) {
      const known = await this.circleSessions.findByToken(this.readTrustedCookie(req, CircleSignInConstants.SESSION_COOKIE));
      // Only somebody this site accepted moves on from the sign-in page: anyone else would be sent
      // from a page that asks them to sign in straight back here.
      const signedIn = Boolean(known) && (await this.signInFromCircle(req, res, ctx, known!));
      return this.backTo(req, res, signedIn && CircleSignInPaths.isSignInPage(returnTo) ? CircleSignInPaths.afterSignIn(returnTo) : returnTo);
    }
    const state = this.newNonce();
    this.setTrustedCookie(req, res, CircleSignInConstants.STATE_COOKIE, state, AuthControllerCircleSignIn.ROUND_MS);
    return res.redirect(303, await this.circleEndpoint(ctx.hub, CircleSignInConstants.ROUTES.WHO, { site: ctx.site.id, state, return: returnTo }));
  }

  /** Whether the session this browser holds on this site is still accepted: 204 yes, 401 no. */
  async circleAlive(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await this.circleSignIn();
    return res.status(!ctx || (await this.localSession(req, ctx)) ? 204 : 401).end();
  }

  /** On the sign-in site: does this browser hold the circle's shared sign-in? */
  async circleWho(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await this.circleSignIn();
    const asker = ctx?.isHub ? ctx.sibling(CoercionUtils.toString(req.query?.site)) : null;
    const state = CoercionUtils.toString(req.query?.state);
    if (!ctx || !asker || !state) return res.redirect(303, '/');
    const returnTo = this.returnPath(req);
    const known = await this.circleSessions.findByToken(this.readTrustedCookie(req, CircleSignInConstants.SESSION_COOKIE));
    const mayCross = known && known.circleId === ctx.circleId && (await this.circleAccount(known.userId, ctx));
    if (!mayCross && ctx.settings.isCommonPage && CircleSignInPaths.isSignInPage(returnTo)) return this.useCommonPage(req, res, asker, returnTo);
    const code = mayCross
      ? await new CircleHandoffService(this.db).mint({ siteId: asker.id, userId: known!.userId, nonce: state, circleSessionId: known!.id })
      : '';
    return res.redirect(303, await this.circleEndpoint(asker, CircleSignInConstants.ROUTES.FINISH, { ...(code ? { code } : {}), state, return: returnTo }));
  }

  /** Back on the asking site: spend the code, if there is one, and go to the page. */
  async circleFinish(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const returnTo = this.returnPath(req);
    const state = CoercionUtils.toString(req.query?.state);
    const held = this.readTrustedCookie(req, CircleSignInConstants.STATE_COOKIE);
    this.clearTrustedCookie(req, res, CircleSignInConstants.STATE_COOKIE);
    // No cookie at all: this browser keeps none, and only the address can say not to ask again.
    if (!held) return res.redirect(303, `${returnTo}${returnTo.includes('?') ? '&' : '?'}${CircleSignInConstants.SKIP_PARAM}=1`);
    const ctx = await this.circleSignIn();
    const handoff = ctx && held === state && req.query?.code ? await new CircleHandoffService(this.db).spend(req.query.code, ctx.site.id, state) : null;
    const known = handoff ? await this.circleSessions.find(handoff.circleSessionId) : null;
    const signedIn = Boolean(ctx && known && known.userId === handoff!.userId && (await this.signInFromCircle(req, res, ctx, known)));
    return this.backTo(req, res, signedIn && CircleSignInPaths.isSignInPage(returnTo) ? CircleSignInPaths.afterSignIn(returnTo) : returnTo);
  }

  /** The common page is the sign-in site's own: remember who sent the visitor, and show it. */
  private useCommonPage(req: Request, res: Response, asker: TenantRecord, returnTo: string) {
    const pending = `${asker.id}|${CircleSignInPaths.afterSignIn(returnTo)}`;
    this.setTrustedCookie(req, res, CircleSignInConstants.RETURN_COOKIE, pending, AuthControllerCircleSignIn.RETURN_MS);
    return this.backTo(req, res, this.signInPathOnly(returnTo));
  }

  /** A session on this site for the person the shared sign-in names. False when this site refuses them. */
  private async signInFromCircle(req: Request, res: Response, ctx: CircleSignIn, session: CircleSession): Promise<boolean> {
    const user = session.circleId === ctx.circleId ? await this.circleAccount(session.userId, ctx) : null;
    if (!user || (await this.readMetaRow(AccountScope.leftSiteKey(user.id, ctx.site.id)))?.value) return false;
    try {
      const result = await this.issueLoginSession(req, res, user, session.id);
      await this.circleSessions.extend(session, new Date(Date.now() + (await this.getSessionDurationMinutes()) * 60_000));
      this.markLinked(req, res);
      this.writePageHandoff(req, res, result);
      await this.manager.writeLog('INFO', `Signed in from the site circle: ${this.normalizeEmail(user.email)}`, 'system', {
        event: 'auth.login.circle', userId: user.id, ip: NetworkAddressUtils.resolveClientIp(req),
      }).catch(() => {});
      return true;
    } catch (error) {
      if (error instanceof WorkspaceAccessDeniedError) return false;
      throw error;
    }
  }
}
