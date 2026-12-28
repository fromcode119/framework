import { ReactNode } from 'react';
import { Reactor, prop } from '@fromcode119/react-class-components';
import { CoreServices, FrameworkPageRecipe, LayoutTargetKind } from '@fromcode119/core/client';
import { AuthShell } from '@react/auth/auth-shell';
import { AuthMode } from '@react/auth/enums/auth-mode.enum';
import { AccountShell } from '@react/account-shell';
import { TokenEmailPreferencesPanel } from '@react/account/token-email-preferences-panel.client';
import { FileShareShell } from '@react/files/file-share-shell.client';

/** A sign-in surface as a page design: the page's recipe names the surface. */
class AuthPageDesign extends Reactor {
  @prop declare entry?: Record<string, unknown> | null;

  render(): ReactNode {
    const mode = AuthMode.fromRecipe(this.entry?.recipe) ?? AuthMode.LOGIN;
    return <AuthShell mode={mode} documentLocale={String(this.entry?.locale || '') || undefined} ssoProviders={this.entry?.ssoProviders} signUpPath={this.entry?.signUpPath as string | undefined} signInProvider={this.entry?.signInProvider} siteSignIn={this.entry?.siteSignIn === true} />;
  }
}

/** The account as a page design. */
class AccountPageDesign extends Reactor {
  @prop declare entry?: Record<string, unknown> | null;

  render(): ReactNode {
    return <AccountShell page={this.entry} />;
  }
}

/** The email preferences an unsubscribe link opens, as a page design: the signed token in the address names the address. */
class EmailPreferencesPageDesign extends Reactor {
  @prop declare entry?: Record<string, unknown> | null;

  render(): ReactNode {
    return <TokenEmailPreferencesPanel documentLocale={String(this.entry?.locale || '') || undefined} />;
  }
}

/** The files a share link opens, as a page design: the token in the address is the credential. */
class FileSharePageDesign extends Reactor {
  @prop declare entry?: Record<string, unknown> | null;

  render(): ReactNode {
    return <FileShareShell documentLocale={String(this.entry?.locale || '') || undefined} />;
  }
}

/**
 * The framework's own page designs: the sign-in surfaces (`auth.*`), the account (`account.shell`), and the pages a
 * link in an email opens (`account.email-preferences`, `files.share`).
 *
 * A site page carrying one of these recipes renders the framework surface INSIDE the theme's layout,
 * like any other page — header, footer and styles are the theme's, the flow is the framework's. A
 * theme never has to know these pages exist for them to work; one that wants a different look
 * restyles the `fc-auth*` / `fc-acct-*` classes, or replaces a recipe with `registerThemeOverrides`.
 *
 * Registered when this module is evaluated, on the server render and in the browser alike, so a page
 * paints the same surface on both sides. Re-registering (a hot reload) replaces the previous entry.
 */
export class FrameworkPageDesigns {
  static readonly NAMESPACE = 'system';
  static readonly AUTH_OWNER = 'auth';
  static readonly ACCOUNT_OWNER = 'account';
  static readonly FILES_OWNER = 'files';

  static register(): void {
    const bridge = CoreServices.getInstance().defaultDesignRuntimeBridge;
    bridge.unregisterByPlugin(FrameworkPageDesigns.NAMESPACE, FrameworkPageDesigns.AUTH_OWNER);
    bridge.registerPluginDefaults({
      namespace: FrameworkPageDesigns.NAMESPACE,
      pluginSlug: FrameworkPageDesigns.AUTH_OWNER,
      layouts: AuthMode.all().map((mode) => ({
        namespace: FrameworkPageDesigns.NAMESPACE, pluginSlug: FrameworkPageDesigns.AUTH_OWNER,
        targetKind: LayoutTargetKind.PAGE, targetKey: mode.recipe, component: AuthPageDesign,
      })),
    });
    bridge.unregisterByPlugin(FrameworkPageDesigns.NAMESPACE, FrameworkPageDesigns.ACCOUNT_OWNER);
    bridge.registerPluginDefaults({
      namespace: FrameworkPageDesigns.NAMESPACE,
      pluginSlug: FrameworkPageDesigns.ACCOUNT_OWNER,
      layouts: [{
        namespace: FrameworkPageDesigns.NAMESPACE, pluginSlug: FrameworkPageDesigns.ACCOUNT_OWNER,
        targetKind: LayoutTargetKind.PAGE, targetKey: FrameworkPageRecipe.ACCOUNT, component: AccountPageDesign,
      }, {
        namespace: FrameworkPageDesigns.NAMESPACE, pluginSlug: FrameworkPageDesigns.ACCOUNT_OWNER,
        targetKind: LayoutTargetKind.PAGE, targetKey: FrameworkPageRecipe.EMAIL_PREFERENCES, component: EmailPreferencesPageDesign,
      }],
    });
    bridge.unregisterByPlugin(FrameworkPageDesigns.NAMESPACE, FrameworkPageDesigns.FILES_OWNER);
    bridge.registerPluginDefaults({
      namespace: FrameworkPageDesigns.NAMESPACE,
      pluginSlug: FrameworkPageDesigns.FILES_OWNER,
      layouts: [{
        namespace: FrameworkPageDesigns.NAMESPACE, pluginSlug: FrameworkPageDesigns.FILES_OWNER,
        targetKind: LayoutTargetKind.PAGE, targetKey: FrameworkPageRecipe.FILE_SHARE, component: FileSharePageDesign,
      }],
    });
  }

  static {
    FrameworkPageDesigns.register();
  }
}
