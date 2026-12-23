import { Loader } from '@/components/ui/view/loader.client';
import { PagePermissionGate } from '@/components/view/page-permission-gate.client';
import { ClientLayoutAuthStateHooks } from '@/app/services/client-layout-auth-state-hooks';
import { ClientLayoutSiteStateHooks } from '@/app/services/client-layout-site-state-hooks';
import { PluginLoader } from '@/app/components/view/plugin-loader.client';
import { WorkspaceAccessDenied } from '@/app/components/view/workspace-access-denied.client';
import { WorkspaceConsoleExitBar } from '@/app/components/view/workspace-console-exit-bar.client';
import { SiteChangedElsewhereBar } from '@/app/components/view/site-changed-elsewhere-bar.client';
import { ReactNode } from 'react';
import { Bridge } from '@fromcode119/react-class-components';
import { IAppearanceSecurityGateProps } from '@/lib/appearance/interfaces/appearance-security-gate-props.interface';
import { IAppearanceSecurityGateValues } from '@/lib/appearance/interfaces/appearance-security-gate-values.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PlatformAccess } from '@/lib/tenants/platform-access';

/**
 * Shared AUTH gate for appearance shells (authentication only — NOT authorization). Runs the same auth
 * state the default shell uses and renders the loading/redirect screens, so an appearance is presentation-
 * only and never re-owns auth. It renders the shell for ANY authenticated user — it deliberately does NOT
 * deny by role. Authorization is the appearance's job (the shell renders role-appropriate views) and the
 * API's job (every endpoint scopes/permits by role server-side). A platform admin AND a restricted operator both
 * log in here; each sees what their role allows. The DEFAULT admin does NOT pass through this gate.
 */
export class AppearanceSecurityGate extends Bridge<IAppearanceSecurityGateValues, IAppearanceSecurityGateProps> {
  protected read(): IAppearanceSecurityGateValues {
    const authState = ClientLayoutAuthStateHooks.useState();
    // A session that stepped out of its site can still be shown a custom console: it needs its way in too.
    return { authState, siteState: ClientLayoutSiteStateHooks.useState(authState.user, authState.isAuthPage) };
  }

  protected present({ authState, siteState }: IAppearanceSecurityGateValues): ReactNode {
    const { Shell, nav, user, children } = this.props;
    if (authState.isInitialized === null || (authState.isAuthLoading && !authState.isAuthPage)) {
      return <div className="flex min-h-screen items-center justify-center fc-canvas transition-colors duration-500 "><Loader className="fc-loader--late" label={AdminI18n.t('shell.auth.signingIn')} /></div>;
    }

    // A WORKSPACE domain reaches the console through THIS gate, not `ClientLayoutShell` — its tenant
    // declares an appearance, so the appearance shell renders instead of the default one. The
    // "this domain refuses your account" answer therefore has to exist in both places or it exists in
    // neither: put on the default shell alone, it never ran on the one surface that needs it most.
    if (authState.workspaceDenied && !authState.isAuthPage) {
      return <WorkspaceAccessDenied />;
    }

    if (!authState.user && !authState.isAuthPage) {
      return <div className="flex min-h-screen items-center justify-center fc-canvas transition-colors duration-500 "><Loader className="fc-loader--late" label={AdminI18n.t('shell.auth.forwarding')} /></div>;
    }

    // Reached only after every branch above, so a visitor with a session, one this workspace refuses,
    // or one still being checked never gets here. That is what keeps an appearance's custom sign-in
    // (rendered by the login PAGE from `ILoginController`) unable to stand in for the authenticated
    // shell: it exists only on a route that only a session-less visitor is shown.
    if (authState.isAuthPage) {
      return <div className="min-h-screen fc-canvas font-sans transition-colors duration-300 ">{children}</div>;
    }

    if (siteState.moving) {
      return <div className="flex min-h-screen items-center justify-center fc-canvas"><Loader className="fc-loader--late" label={AdminI18n.t('shell.auth.signingIn')} /></div>;
    }

    // Authed user (any role) on a normal page. PluginLoader is the shared DATA layer (loads plugin metadata + the
    // admin menu into the plugins context); it lives here so the appearance path gets the same populated
    // nav the default shell does, without touching ClientLayoutShell. The gate owns the authed user, so it
    // supplies the user model to the presentation shell (falling back to any caller-provided user).
    const shellUser = authState.user
      ? { email: authState.user.email, roles: authState.user.roles, canManagePlatform: PlatformAccess.canManagePlatform(authState.user) }
      : user;
    return (
      <>
        <PluginLoader />
        {/* Above the shell, not inside it: an appearance draws its own chrome and need not carry a site
            switcher, so the way back from a workspace opened as its console is the framework's to draw. */}
        <WorkspaceConsoleExitBar />
        <SiteChangedElsewhereBar />
        <Shell nav={nav} user={shellUser}><PagePermissionGate>{children}</PagePermissionGate></Shell>
      </>
    );
  }
}
