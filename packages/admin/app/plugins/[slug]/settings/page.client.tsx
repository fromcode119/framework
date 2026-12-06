import { ReactElement } from 'react';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { RouteParamsPage } from '@/components/view/route-params-page.client';

export class PluginSettingsRedirectPage extends RouteParamsPage<{ slug: string }> {
  protected routeResolved(route: { slug: string }): void {
    this.router.replace(AdminConstants.ROUTES.PLUGINS.SETTINGS_TAB(route.slug));
  }

  render(): ReactElement {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <span className="fc-loader__ring fc-loader__ring--page" aria-hidden="true" />
      </div>
    );
  }
}
