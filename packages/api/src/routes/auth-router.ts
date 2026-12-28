import { NotAppSessionRoute } from '@api/utils/not-app-session-route';
import { BaseRouter } from '@fromcode119/core';
import { AuthManager } from '@fromcode119/auth';
import { PluginManager } from '@fromcode119/core';
import { AuthController } from '@api/controllers/auth';
import { CircleSignInConstants, FrameworkAlertCatalog, RouteConstants } from '@fromcode119/core';
import { SsoUserResolverService } from '@api/controllers/auth/sso/sso-user-resolver-service';
import { SelfServeWorkspaceService } from '@api/services/tenants/self-serve-workspace-service';
import { TenantAdminService } from '@api/services/tenants/tenant-admin-service';
import { ThemeManager } from '@fromcode119/core';

/**
 * Authentication router (class-based implementation).
 * 
 * Handles all authentication-related endpoints:
 * - Login/logout
 * - Registration and email verification
 * - Password reset
 * - SSO provider integration
 * - Session management
 * - API token management
 * 
 * @example
 * ```typescript
 * const authRouter = new AuthRouter(pluginManager, authManager);
 * app.use('/auth', authRouter.router);
 * ```
 */
export class AuthRouter extends BaseRouter {
  private controller: AuthController;

  constructor(
    private manager: PluginManager,
    private auth: AuthManager,
    workspaces?: { themeManager: ThemeManager; uploadsDir: string },
  ) {
    super();
    this.controller = new AuthController(manager, auth);
    // Sign-up on a site that offers one creates the person their own workspace — through the same
    // service the Sites admin creates workspaces with.
    if (workspaces) this.controller.offerWorkspacesWith(new SelfServeWorkspaceService(new TenantAdminService(manager, workspaces.themeManager, workspaces.uploadsDir), manager));
    // The platform's own emails, for the email catalog (System → Emails).
    // The platform's own emails in the catalog: the auth emails, then the alerts to its operators.
    this.controller.registerEmailCatalog();
    FrameworkAlertCatalog.register(manager);
    // Wire the Google/Apple id-token verifier onto the SSO resolution hook that AuthControllerSso.ssoLogin
    // calls. Registered once here; the resolver reads accepted client IDs from the `sso` integration config.
    const ssoResolver = new SsoUserResolverService(manager);
    manager.hooks.on('auth:sso:resolve-user', (payload: any) => ssoResolver.resolve(payload));
  }

  protected registerRoutes(): void {
    // Public authentication endpoints
    this.get(RouteConstants.SEGMENTS.STATUS, this.controller.getStatus);
    this.post(RouteConstants.SEGMENTS.SETUP, this.controller.setup);
    this.post(RouteConstants.SEGMENTS.REGISTER, this.controller.register);
    this.get(RouteConstants.SEGMENTS.PASSWORD_POLICY, this.controller.getPasswordPolicy);
    this.post(RouteConstants.SEGMENTS.VERIFY_EMAIL, this.controller.verifyEmail);
    this.post(RouteConstants.SEGMENTS.RESEND_VERIFICATION, this.controller.resendVerification);
    this.post(RouteConstants.SEGMENTS.FORGOT_PASSWORD, this.controller.forgotPassword);
    this.post(RouteConstants.SEGMENTS.RESET_PASSWORD, this.controller.resetPassword);
    
    // SSO endpoints
    this.get(RouteConstants.SEGMENTS.SSO_PROVIDERS, this.controller.getSsoProviders);
    this.post(RouteConstants.SEGMENTS.SSO_LOGIN, this.controller.ssoLogin);
    this.get(RouteConstants.SEGMENTS.ANONYMOUS, this.controller.anonymousAvailability);
    this.post(RouteConstants.SEGMENTS.ANONYMOUS, this.controller.anonymousSignIn);
    this.post(RouteConstants.SEGMENTS.ANONYMOUS_LINK, this.auth.guard(), this.controller.linkAnonymous);
    // Redirect sign-in (OAuth authorization code + PKCE): the browser navigates to start, the provider
    // sends it back to callback. Both are public: the visitor is signing in.
    this.get(RouteConstants.SEGMENTS.SSO_START, this.controller.ssoStart);
    this.get(RouteConstants.SEGMENTS.SSO_CALLBACK, this.controller.ssoCallback);
    // Apple's answer arrives as a form POST to the same address.
    this.post(RouteConstants.SEGMENTS.SSO_CALLBACK, this.controller.ssoCallback);
    // The provider gave no address: the one the person types, proved by the code sent to it.
    this.post(RouteConstants.SEGMENTS.SSO_EMAIL, this.controller.ssoEmail);
    // A sign-in link a plugin emailed: public, the visitor is signing in.
    this.get(RouteConstants.SEGMENTS.SIGN_IN_LINK, this.controller.signInWithLink);
    // Signed in on the site that sold a workspace: a key into that workspace's console, spent on its own host.
    this.post(RouteConstants.SEGMENTS.WORKSPACE_CONSOLE, this.auth.guard(), NotAppSessionRoute.guard, this.controller.workspaceConsole);
    // Whether the account stays on this site; only asks, where the post above hands over a key.
    this.get(RouteConstants.SEGMENTS.WORKSPACE_CONSOLE, this.auth.guard(), this.controller.accountStays);
    // The same, as a link: signed in on the selling site, the browser goes straight into the console.
    this.get(RouteConstants.SEGMENTS.WORKSPACE_CONSOLE_OPEN, NotAppSessionRoute.guard, this.controller.openWorkspaceConsole);
    this.get(RouteConstants.SEGMENTS.WORKSPACE_CONSOLE_ENTER, this.controller.enterConsole);
    
    // A circle's shared sign-in: browser redirects between its sites' own hosts. Public: each step
    // reads its own cookies and one-time code.
    const CIRCLE = CircleSignInConstants.ROUTES;
    this.get(CIRCLE.GO, this.controller.circleGo);
    this.get(CIRCLE.WHO, this.controller.circleWho);
    this.get(CIRCLE.FINISH, this.controller.circleFinish);
    this.get(CIRCLE.HELLO, this.controller.circleHello);
    this.get(CIRCLE.SEND, this.controller.circleSend);
    this.get(CIRCLE.ENTER, this.controller.circleEnter);
    this.get(CIRCLE.ALIVE, this.controller.circleAlive);

    // Login/logout
    this.post(RouteConstants.SEGMENTS.LOGIN, this.controller.login);
    this.post(RouteConstants.SEGMENTS.LOGOUT, this.controller.logout);
    // Tenant switching. Both are behind the auth guard: which tenants you may enter is not public,
    // and switching re-mints your session.
    this.get(RouteConstants.SEGMENTS.HOST_INFO, this.controller.hostInfo);
    this.get(RouteConstants.SEGMENTS.TENANTS_AVAILABLE, this.auth.guard(), this.controller.availableTenants);
    this.post(RouteConstants.SEGMENTS.TENANTS_SELECT, this.auth.guard(), NotAppSessionRoute.guard, this.controller.selectTenant);
    this.post(RouteConstants.SEGMENTS.TENANTS_LEAVE, this.auth.guard(), NotAppSessionRoute.guard, this.controller.leaveTenant);

    // User security (requires authentication)
    this.get(RouteConstants.SEGMENTS.SECURITY, this.auth.guard(), this.controller.getMySecurityState);
    this.patch(RouteConstants.SEGMENTS.PROFILE, this.auth.guard(), this.controller.updateMyProfile);
    this.get(RouteConstants.SEGMENTS.ME_PERSON, this.auth.guard(), this.controller.getMyPerson);
    this.patch(RouteConstants.SEGMENTS.ME_PERSON, this.auth.guard(), this.controller.updateMyPerson);
    this.get(RouteConstants.SEGMENTS.ME_PERSON_FIELDS, this.auth.guard(), this.controller.getMyPersonFields);
    this.patch(RouteConstants.SEGMENTS.ME_PERSON_FIELDS, this.auth.guard(), this.controller.updateMyPersonFields);
    this.post(RouteConstants.SEGMENTS.VERIFY_PASSWORD, this.auth.guard(), this.controller.verifyPassword);
    this.post(RouteConstants.SEGMENTS.CHANGE_PASSWORD, this.auth.guard(), this.controller.changePassword);
    this.get(RouteConstants.SEGMENTS.ACCOUNT_EXPORT, this.auth.guard(), this.controller.exportMyData);
    this.get(RouteConstants.SEGMENTS.ACCOUNT_DELETE, this.auth.guard(), this.controller.accountDeletionChoices);
    this.post(RouteConstants.SEGMENTS.ACCOUNT_DELETE, this.auth.guard(), this.controller.deleteMyAccount);
    this.post(RouteConstants.SEGMENTS.EMAIL_CHANGE_REQUEST, this.auth.guard(), this.controller.requestEmailChange);
    this.post(RouteConstants.SEGMENTS.EMAIL_CHANGE_CONFIRM, this.controller.confirmEmailChange);
    this.get(RouteConstants.SEGMENTS.TWO_FACTOR_STATUS, this.auth.guard(), this.controller.getMyTwoFactorStatus);
    this.post(RouteConstants.SEGMENTS.TWO_FACTOR_SETUP, this.auth.guard(), this.controller.setupMyTwoFactor);
    this.post(RouteConstants.SEGMENTS.TWO_FACTOR_VERIFY, this.auth.guard(), this.controller.verifyMyTwoFactor);
    this.post(RouteConstants.SEGMENTS.TWO_FACTOR_RECOVERY, this.auth.guard(), this.controller.regenerateMyRecoveryCodes);
    this.delete(RouteConstants.SEGMENTS.TWO_FACTOR_DISABLE, this.auth.guard(), this.controller.disableMyTwoFactor);

    // Session management (user)
    this.get(RouteConstants.SEGMENTS.SESSIONS_ME, this.auth.guard(), this.controller.getMySessions);
    this.post(RouteConstants.SEGMENTS.SESSIONS_RENEW, this.auth.guard(), this.controller.renewAppSession);
    this.post(RouteConstants.SEGMENTS.SESSIONS_ID_REVOKE, this.auth.guard(), this.controller.revokeMySession);
    this.post(RouteConstants.SEGMENTS.SESSIONS_REVOKE_OTHERS, this.auth.guard(), this.controller.revokeOtherSessions);

    // API token management (user)
    this.get(RouteConstants.SEGMENTS.API_TOKENS, this.auth.guard(), this.controller.listMyApiTokens);
    this.post(RouteConstants.SEGMENTS.API_TOKENS, this.auth.guard(), NotAppSessionRoute.guard, this.controller.createMyApiToken);
    this.delete(RouteConstants.SEGMENTS.API_TOKENS_ID, this.auth.guard(), this.controller.revokeMyApiToken);

    // Admin-only endpoints
    this.get(RouteConstants.SEGMENTS.SESSIONS, this.auth.guard(['admin']), this.controller.getSessions);
    this.post(RouteConstants.SEGMENTS.SESSIONS_ID_KILL, this.auth.guard(['admin']), this.controller.killSession);
    this.post(RouteConstants.SEGMENTS.ADMIN_SEND_PASSWORD_RESET, this.auth.guard(['admin']), this.controller.adminSendPasswordReset);
  }
}
