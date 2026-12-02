import { Request, Response } from 'express';
import { CircleSession, CircleSignIn, CircleSignInConstants, CoercionUtils, TenantRecord, TenantRegistryService, TenantResolverService, CircleHandoffService, LocalPathUtils } from '@fromcode119/core';
import { AuthControllerCircleSupport } from '@api/controllers/auth/auth-controller-circle-support';
import { CircleLocalSession } from '@api/controllers/auth/circle/circle-local-session';

/**
 * Telling the circle about a sign-in that just happened on one of its sites, whichever form or
 * provider it went through: the sign-in site gets the shared cookie and the site session hangs from it.
 *
 * On another host that takes three redirects — the sign-in site hands out a one-time value, the site
 * turns its own session into a code bound to it, and the sign-in site spends that code — so only the
 * browser that holds both cookies can complete it.
 */
export class AuthControllerCirclePublish extends AuthControllerCircleSupport {
  /** On the sign-in site: step one, hand the browser a one-time value and send it back. */
  async circleHello(req: Request, res: Response) {
    const ctx = await this.circleSignIn();
    const asker = ctx?.isHub ? ctx.sibling(CoercionUtils.toString(req.query?.site)) : null;
    if (!asker) return res.redirect(303, '/');
    const nonce = this.newNonce();
    this.setTrustedCookie(req, res, CircleSignInConstants.HELLO_COOKIE, nonce, AuthControllerCirclePublish.ROUND_MS);
    return res.redirect(303, await this.circleEndpoint(asker, CircleSignInConstants.ROUTES.SEND, { hello: nonce, return: this.returnPath(req) }));
  }

  /** On the signed-in site: step two, a code made from this browser's session. */
  async circleSend(req: Request, res: Response) {
    const ctx = await this.circleSignIn();
    const local = ctx && !ctx.isHub ? await this.localSession(req, ctx) : null;
    const nonce = CoercionUtils.toString(req.query?.hello);
    if (!ctx || !local || !nonce) return this.backTo(req, res, this.returnPath(req));
    this.markLinked(req, res);
    if (local.circleSessionId || !(await this.circleAccount(local.userId, ctx))) return this.backTo(req, res, this.returnPath(req));
    const code = await new CircleHandoffService(this.db).mint({ siteId: ctx.hub.id, userId: local.userId, nonce, sourceTokenId: local.tokenId });
    return res.redirect(303, await this.circleEndpoint(ctx.hub, CircleSignInConstants.ROUTES.ENTER, { code, site: ctx.site.id, return: this.returnPath(req) }));
  }

  /** On the sign-in site: step three, spend the code and open (or join) the shared sign-in. */
  async circleEnter(req: Request, res: Response) {
    const ctx = await this.circleSignIn();
    const asker = ctx?.isHub ? ctx.sibling(CoercionUtils.toString(req.query?.site)) : null;
    if (!ctx || !asker) return res.redirect(303, '/');
    const nonce = this.readTrustedCookie(req, CircleSignInConstants.HELLO_COOKIE);
    this.clearTrustedCookie(req, res, CircleSignInConstants.HELLO_COOKIE);
    const handoff = await new CircleHandoffService(this.db).spend(req.query?.code, ctx.site.id, nonce);
    const source = handoff ? await this.sessionByTokenId(handoff.sourceTokenId) : null;
    if (source && source.userId === handoff!.userId && (await this.circleAccount(source.userId, ctx))) {
      await this.joinCircle(req, res, ctx, source);
    }
    return this.leaveSignInSite(req, res, ctx, asker, this.returnPath(req));
  }

  /** A signed-in session on this site that the circle does not know about yet. */
  protected async publishToCircle(req: Request, res: Response, ctx: CircleSignIn, local: CircleLocalSession, returnTo: string) {
    this.markLinked(req, res);
    if (!(await this.circleAccount(local.userId, ctx))) return this.backTo(req, res, returnTo);
    if (!ctx.isHub) {
      return res.redirect(303, await this.circleEndpoint(ctx.hub, CircleSignInConstants.ROUTES.HELLO, { site: ctx.site.id, return: returnTo }));
    }
    await this.joinCircle(req, res, ctx, local);
    return this.leaveSignInSite(req, res, ctx, ctx.site, returnTo);
  }

  /**
   * Hangs a site session from this browser's shared sign-in, opening one if there is none. Another
   * account's shared sign-in in this browser ends first: a browser is one person across the circle.
   */
  private async joinCircle(req: Request, res: Response, ctx: CircleSignIn, source: CircleLocalSession): Promise<void> {
    let session: CircleSession | null = await this.circleSessions.findByToken(this.readTrustedCookie(req, CircleSignInConstants.SESSION_COOKIE));
    if (session && (session.userId !== source.userId || session.circleId !== ctx.circleId)) {
      await this.circleSessions.end(session.id);
      session = null;
    }
    if (!session) {
      const opened = await this.circleSessions.open(ctx.circleId, source.userId, source.expiresAt);
      session = opened.session;
      this.setTrustedCookie(req, res, CircleSignInConstants.SESSION_COOKIE, opened.token, source.expiresAt.getTime() - Date.now());
    }
    await this.circleSessions.link(session, source.tokenId);
    await this.circleSessions.extend(session, source.expiresAt);
  }

  /** Back where the visitor was — or, after the common page, to the site that sent them to it. */
  private async leaveSignInSite(req: Request, res: Response, ctx: CircleSignIn, site: TenantRecord, returnTo: string) {
    const pending = this.pendingReturn(req, ctx);
    if (pending) {
      this.clearTrustedCookie(req, res, CircleSignInConstants.RETURN_COOKIE);
      return res.redirect(303, await this.circleEndpoint(pending.site, CircleSignInConstants.ROUTES.GO, { return: pending.path }));
    }
    if (site.id === ctx.site.id) return this.backTo(req, res, returnTo);
    return res.redirect(303, await this.siteAddress(site, returnTo));
  }

  private pendingReturn(req: Request, ctx: CircleSignIn): { site: TenantRecord; path: string } | null {
    const [siteId, path] = this.readTrustedCookie(req, CircleSignInConstants.RETURN_COOKIE).split('|');
    const site = ctx.sibling(siteId ?? '');
    const local = LocalPathUtils.safe(path);
    return site && local ? { site, path: local } : null;
  }
}
