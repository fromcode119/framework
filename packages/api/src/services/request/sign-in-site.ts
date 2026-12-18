import { RequestContextUtils } from '@fromcode119/core';
import { IDatabaseManager } from '@fromcode119/database';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';

/**
 * Work done on the site where a person signs in. On a site's customers' console that is the selling site:
 * the console's people sign in there (`WorkspaceHostService.signInOf`), and a workspace sold there has no
 * address of its own. A set-password link issued in the workspace had nowhere to point ("Frontend base URL
 * is not configured"), and a token kept there could not be used on the selling site's page. Anywhere else
 * it is the request's own site, as before. Rights are checked before, in the request's own site.
 *
 * Both scopes move together, the request's and the database's, as `SitePackagePublisher` does: the row
 * written must be the selling site's, not only the address read.
 */
export class SignInSite {
  static run<T>(req: unknown, db: IDatabaseManager, work: () => Promise<T>): Promise<T> {
    const site = WorkspaceHostService.customerConsoleOf(req);
    const store = RequestContextUtils.storage.getStore();
    if (!site || !store) return work();
    return RequestContextUtils.storage.run({ ...store, tenantId: site.id }, () => db.withTenant(site.id, work));
  }
}
