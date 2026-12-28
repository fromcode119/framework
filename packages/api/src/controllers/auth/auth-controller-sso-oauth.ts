import { Request, Response } from 'express';
import { ApiPathUtils, AppPathConstants, ApplicationUrlUtils, CoercionUtils, CookieConstants, RequestContextUtils, RouteConstants, ShownSites, SiteBaseUrl, SystemConstants } from '@fromcode119/core';
import { ApiConfig } from '@api/config/api-config';
import { ApiUrlUtils } from '@api/utils/url';
import { AuthControllerAnonymous } from '@api/controllers/auth/auth-controller-anonymous';
import { SignupDetailsStep } from '@api/controllers/auth/signup-details-step';
import { SsoOauthProvider } from '@api/controllers/auth/sso/enums/sso-oauth-provider.enum';
import { SsoEmailTicket } from '@api/controllers/auth/sso/sso-email-ticket';
import { SsoSignInError } from '@api/controllers/auth/sso/enums/sso-sign-in-error.enum';
import { SsoOauthClientFactory } from '@api/controllers/auth/sso/sso-oauth-client-factory';
import { SsoOauthState } from '@api/controllers/auth/sso/sso-oauth-state';
import { WorkspaceAccessDeniedError } from '@api/services/request/workspace-access-denied-error';

/**
 * "Continue with Google / Microsoft / GitHub" on the storefront: the OAuth redirect sign-in.
 *
 * `start` sends the browser to the provider with a fresh state and PKCE challenge; the provider sends
 * it back to `callback`, which exchanges the code on the back channel, signs the account in with the
 * same rules as every other SSO login, and returns the visitor to where they started. Every refusal is
 * a redirect back with `?ssoError=<code>`, which the storefront's sign-in buttons translate.
 *
 * The address a site registers with a provider is `<site>/api/auth/sso/<provider>/callback`, or the same
 * endpoint on the site's api host when the provider's settings ask for it. Apple answers with a form
 * POST instead of a redirect; both arrive at the same `callback`. A site shown under a path of another
 * site's address (`example.com/de`) uses that site's registered address, which passes the answer on to it.
 */
export class AuthControllerSsoOauth extends AuthControllerAnonymous {
  private static readonly HANDOFF_SECONDS = 60;
  /** What a provider answers when the visitor pressed Cancel there: they are back on the page they left, and nothing went wrong. */
  private static readonly CANCELLED = new Set(['access_denied', 'user_cancelled_authorize']);

  async ssoStart(req: Request, res: Response) {
    const errorTo = SsoOauthState.localPath(CoercionUtils.toString(req.query?.errorTo)) || ApiConfig.getInstance().appRoutes.auth.LOGIN;
    const provider = SsoOauthProvider.resolve(CoercionUtils.toString(req.params?.provider));
    if (!(await this.isStorefrontSignInEnabled())) return this.refuse(res, errorTo, SsoSignInError.SIGN_IN_DISABLED);
    const client = provider ? await new SsoOauthClientFactory(this.manager).forProvider(provider) : null;
    if (!provider || !client) return this.refuse(res, errorTo, SsoSignInError.NOT_ENABLED);

    const returnTo = SsoOauthState.localPath(CoercionUtils.toString(req.query?.returnTo)) || RouteConstants.SEGMENTS.ACCOUNT;
    const shown = await this.shownSites().addressOf(String(RequestContextUtils.getTenantId() ?? ''));
    const redirectUri = await this.ssoRedirectUri(req, provider, client.returnsOnApiHost);
    const state = SsoOauthState.begin(returnTo, errorTo, redirectUri, CoercionUtils.toString(req.query?.workspaceName), shown.path);
    const grant = await this.auth.generateGrantToken(
      { userId: provider.value, purpose: SsoOauthState.PURPOSE, scope: state.scope(provider.value, RequestContextUtils.getTenantId() ?? null) },
      { expiresIn: SsoOauthState.TTL_SECONDS },
    );
    res.cookie(CookieConstants.SSO_STATE, state.serialize(grant), this.stateCookieOptions(req, provider));
    return res.redirect(302, client.authorizationUrl(state.redirectUri, state.state, state.challenge, state.nonce));
  }

  async ssoCallback(req: Request, res: Response) {
    const provider = SsoOauthProvider.resolve(CoercionUtils.toString(req.params?.provider));
    // The state cookie and the session belong to the website. An answer that arrives on the api host is
    // passed on to it unchanged; 307 keeps Apple's POST and its form.
    const onwards = provider ? await this.shownSiteCallback(req, provider) || await this.websiteCallback(req, provider) : '';
    if (onwards) return res.redirect(307, onwards);
    const parsed = SsoOauthState.parse(req.cookies?.[CookieConstants.SSO_STATE]);
    if (provider) res.clearCookie(CookieConstants.SSO_STATE, { ...this.stateCookieOptions(req, provider), maxAge: undefined });
    const errorTo = parsed?.state.errorTo || ApiConfig.getInstance().appRoutes.auth.LOGIN;

    const answer = AuthControllerSsoOauth.providerAnswer(req);
    // A provider that answers by POST is never answered by a link: its callback takes only the POST.
    if (provider?.returnsByPost && req.method !== 'POST') return this.refuse(res, errorTo, SsoSignInError.INVALID_STATE);
    if (!provider || !parsed || !parsed.state.matches(CoercionUtils.toString(answer.state))) return this.refuse(res, errorTo, SsoSignInError.INVALID_STATE);
    const scope = parsed.state.scope(provider.value, RequestContextUtils.getTenantId() ?? null);
    if (!(await this.auth.verifyGrantToken(parsed.grant, { userId: provider.value, purpose: SsoOauthState.PURPOSE, scope }))) {
      return this.refuse(res, errorTo, SsoSignInError.INVALID_STATE);
    }
    if (!(await this.isStorefrontSignInEnabled())) return this.refuse(res, errorTo, SsoSignInError.SIGN_IN_DISABLED);
    const code = CoercionUtils.toString(answer.code);
    if (AuthControllerSsoOauth.CANCELLED.has(CoercionUtils.toString(answer.error))) return res.redirect(302, errorTo);
    if (answer.error || !code) return this.refuse(res, errorTo, SsoSignInError.PROVIDER);
    const client = await new SsoOauthClientFactory(this.manager).forProvider(provider);
    if (!client) return this.refuse(res, errorTo, SsoSignInError.NOT_ENABLED);

    let identity;
    try {
      identity = await client.identify(code, parsed.state.redirectUri, parsed.state.verifier, AuthControllerSsoOauth.postedName(answer.user), parsed.state.nonce);
    } catch (error: any) {
      this.logger.warn(`[AuthController] ${provider.value} sign-in failed at the provider: ${error?.message || error}`);
      return this.refuse(res, errorTo, SsoSignInError.PROVIDER);
    }

    const user = await this.resolveSsoAccount(req, identity, provider.value, parsed.state.workspaceName);
    if (user === SsoSignInError.NO_EMAIL) {
      return res.redirect(302, await this.askForEmail(req, res, SsoEmailTicket.of(provider.value, identity, parsed.state.workspaceName), parsed.state.returnTo));
    }
    if (user instanceof SsoSignInError) return this.refuse(res, errorTo, user);
    // A redirect cannot stop to ask for the second factor, and skipping it would make the provider a way
    // around it. The account signs in with its password and code instead.
    if (await this.isTwoFactorEnabled(user.id)) return this.refuse(res, errorTo, SsoSignInError.TWO_FACTOR);

    let loginResult;
    try {
      loginResult = await this.completeSsoSignIn(req, res, user, provider.value);
    } catch (error) {
      if (error instanceof WorkspaceAccessDeniedError) return this.refuse(res, errorTo, SsoSignInError.WORKSPACE_DENIED);
      throw error;
    }
    this.writePageHandoff(req, res, loginResult);
    return res.redirect(302, await this.afterSignIn(user, parsed.state.returnTo));
  }

  /** Keeps who signed in at the provider, and says where the visitor goes to give the address it did not. */
  private async askForEmail(req: Request, res: Response, ticket: SsoEmailTicket, returnTo: string): Promise<string> {
    const grant = await this.auth.generateGrantToken(
      { userId: ticket.provider, purpose: SsoEmailTicket.PURPOSE, scope: ticket.scope(RequestContextUtils.getTenantId() ?? null) },
      { expiresIn: SsoEmailTicket.TTL_SECONDS },
    );
    res.cookie(CookieConstants.SSO_EMAIL, ticket.serialize(grant), this.emailTicketCookieOptions(req));
    return `${AppPathConstants.AUTH.YOUR_EMAIL}/${ticket.provider}?next=${encodeURIComponent(returnTo)}`;
  }

  protected emailTicketCookieOptions(req: Request) {
    return { ...this.getCookieOptions(req, false, SsoEmailTicket.TTL_SECONDS * 1000), path: ApiPathUtils.versioned(SystemConstants.API_PATH.AUTH.SSO_EMAIL) };
  }

  /** Where the person goes now. They are signed in already: a failure here never keeps them from going on. */
  protected async afterSignIn(user: { id: number; email?: string }, returnTo: string): Promise<string> {
    const step = new SignupDetailsStep(this.db, (key) => this.getMetaValue(key), (key, value) => this.upsertMeta(key, value));
    try {
      return await step.pathFor(user, String(RequestContextUtils.getTenantId() ?? ''), returnTo);
    } catch (error: any) {
      this.logger.warn(`[AuthController] could not tell whether to ask for sign-up details: ${error?.message || error}`);
      return returnTo;
    }
  }

  /**
   * The session cookie is httpOnly, so after a redirect sign-in the page cannot see who signed in. The
   * client session store adopts this short-lived summary on the next page — the same user a password
   * login returns. Host-only (no Domain), so the page that reads it can also delete it.
   */
  protected writePageHandoff(req: Request, res: Response, loginResult: { user?: any }): void {
    const user = loginResult.user;
    const summary = { id: user?.id, email: user?.email, firstName: user?.firstName, lastName: user?.lastName, roles: user?.roles };
    res.cookie(CookieConstants.SSO_HANDOFF, Buffer.from(JSON.stringify(summary)).toString('base64url'), {
      ...this.getCookieOptions(req, false, AuthControllerSsoOauth.HANDOFF_SECONDS * 1000),
      httpOnly: false,
      domain: undefined,
    });
  }

  /** The callback address registered with the provider: on this site's storefront host, or its api host. */
  protected async ssoRedirectUri(req: Request, provider: SsoOauthProvider, onApiHost: boolean): Promise<string> {
    const path = AuthControllerSsoOauth.callbackPath(provider);
    const siteId = String(RequestContextUtils.getTenantId() ?? '');
    const owner = await this.shownSites().ownerOf(siteId);
    const apiAddress = onApiHost ? await SiteBaseUrl.apiHostUrl(owner?.id ?? siteId, path) : '';
    if (apiAddress) return apiAddress;
    const ownerAddress = owner ? await SiteBaseUrl.forSite(owner.id, ApplicationUrlUtils.FRONTEND_APP) : '';
    return `${ownerAddress || await this.getFrontendBaseUrl(req)}${path}`;
  }

  /** The callback of the site under this one's address that started the sign-in; '' when it was this site. */
  private async shownSiteCallback(req: Request, provider: SsoOauthProvider): Promise<string> {
    const answer = AuthControllerSsoOauth.providerAnswer(req);
    const path = SsoOauthState.sitePathOf(answer.state);
    const site = path ? await this.shownSites().at(String(RequestContextUtils.getTenantId() ?? ''), path) : null;
    const address = site ? await SiteBaseUrl.forSite(site.id, ApplicationUrlUtils.FRONTEND_APP) : '';
    if (!address) return '';
    const onwards = new URL(`${address}${AuthControllerSsoOauth.callbackPath(provider)}`);
    onwards.search = new URL(req.originalUrl || '/', address).search;
    return onwards.toString();
  }

  private shownSites(): ShownSites {
    return new ShownSites(this.db);
  }

  /** The website's own callback for an answer that arrived on the site's api host; '' for any other host. */
  private async websiteCallback(req: Request, provider: SsoOauthProvider): Promise<string> {
    const apiHost = await SiteBaseUrl.apiHostUrl(String(RequestContextUtils.getTenantId() ?? ''));
    const host = ApiUrlUtils.getRequestHostname(req);
    if (!apiHost || new URL(apiHost).hostname !== host) return '';
    const website = new URL(`${await this.getFrontendBaseUrl(req)}${AuthControllerSsoOauth.callbackPath(provider)}`);
    if (website.hostname === host) return '';
    website.search = new URL(req.originalUrl || '/', apiHost).search;
    return website.toString();
  }

  private static callbackPath(provider: SsoOauthProvider): string {
    return ApiPathUtils.versioned(ApiPathUtils.fillPath(SystemConstants.API_PATH.AUTH.SSO_CALLBACK, { provider: provider.value }));
  }

  /** The provider's answer: the query of a redirect, or the form fields of Apple's POST. */
  private static providerAnswer(req: Request): Record<string, unknown> {
    const source = req.method === 'POST' ? req.body : req.query;
    return source && typeof source === 'object' ? source as Record<string, unknown> : {};
  }

  /** The name Apple posts as JSON in `user` on a person's first sign-in; nothing on later ones. */
  private static postedName(raw: unknown): { firstName?: string; lastName?: string } {
    try {
      const name = JSON.parse(CoercionUtils.toString(raw) || '{}')?.name;
      if (!name) return {};
      return { firstName: CoercionUtils.toString(name.firstName), lastName: CoercionUtils.toString(name.lastName) };
    } catch {
      return {};
    }
  }

  /** A redirect sign-in is always a storefront sign-in, whatever surface the provider's redirect looks like. */
  private async isStorefrontSignInEnabled(): Promise<boolean> {
    return this.getSettingBoolean(SystemConstants.META_KEY.FRONTEND_AUTH_ENABLED, true);
  }

  /**
   * The state cookie travels only to this provider's callback, and lives as long as the grant sealing it.
   * A provider that answers with a cross-site form POST (Apple) only gets it back as `SameSite=None`,
   * which a browser accepts only on a Secure cookie; the sealed grant and the state match are what
   * protect that callback, not the cookie's site rule.
   */
  private stateCookieOptions(req: Request, provider: SsoOauthProvider) {
    const options = {
      ...this.getCookieOptions(req, false, SsoOauthState.TTL_SECONDS * 1000),
      path: AuthControllerSsoOauth.callbackPath(provider),
    };
    return provider.returnsByPost ? { ...options, sameSite: 'none', secure: true } : options;
  }

  private refuse(res: Response, path: string, error: SsoSignInError) {
    const url = new URL(path, 'http://local');
    url.searchParams.set('ssoError', error.value);
    return res.redirect(302, `${url.pathname}${url.search}${url.hash}`);
  }
}
