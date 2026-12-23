import { ReactElement } from 'react';
import { bound } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminRichText } from '@/components/ui/view/admin-rich-text.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminPathUtils } from '@/lib/admin-path';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** Signed in, member of no site. Said plainly, rather than an admin whose every screen refuses. */
export class NoSiteAccess extends AdminComponent {
  @bound private async signOut(): Promise<void> {
    // Ends the session on the server too; the page is then loaded anew, so nothing of this account stays in it.
    await this.auth.logout();
    window.location.href = AdminPathUtils.toSitePath(AdminConstants.ROUTES.AUTH.LOGIN);
  }

  render(): ReactElement {
    return (
      <div className="flex min-h-screen items-center justify-center fc-canvas p-6 ">
        <div className="w-full max-w-md space-y-5">
          <div className="space-y-1.5">
            <h1 className="text-xl font-medium tracking-tight fc-tone-text">{AdminI18n.t('shell.chooser.noAccess')}</h1>
            <p className="text-xs leading-relaxed fc-tone-muted">
              <AdminRichText k="shell.chooser.signedInAs" vars={{ email: this.auth.user?.email }} classes={{ strong: 'font-medium fc-tone-text' }} />{' '}
              {AdminI18n.t('shell.chooser.emptyText')}
            </p>
          </div>
          <Button type="button" variant={ButtonVariant.GHOST} block onClick={this.signOut}>{AdminI18n.t('shell.account.signOut')}</Button>
        </div>
      </div>
    );
  }
}
