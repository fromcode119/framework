import { ApiPathUtils } from '@core/api/api-path-utils';
import { AdminUserClient } from '@core/clients/admin-user-client';
import { ApiScopeClient } from '@core/clients/api-scope-client';
import { BrowserStateClient } from '@core/clients/browser-state-client';
import { CollectionScopeClient } from '@core/clients/collection-scope-client';
import { SettingsScopeClient } from '@core/clients/settings-scope-client';
import { SystemAuthClient } from '@core/clients/system-auth-client';
import { SystemAuthSession } from '@core/clients/system-auth-session';
import { OAuthPathConstants } from '@core/constants/oauth-path.constants';

export class SdkClient {
  constructor(
    private readonly requester: {
      get: (path: string, options?: any) => Promise<any>;
      post: (path: string, body?: any, options?: any) => Promise<any>;
      put: (path: string, body?: any, options?: any) => Promise<any>;
      patch: (path: string, body?: any, options?: any) => Promise<any>;
      delete: (path: string, options?: any) => Promise<any>;
      getBaseUrl?: () => string;
    },
  ) {}

  getAuth(): ApiScopeClient {
    return new ApiScopeClient(this.requester, ApiPathUtils.authPath());
  }

  getSystemAuth(): SystemAuthClient {
    return new SystemAuthClient(this.requester);
  }

  getSystemAuthSession(): SystemAuthSession {
    return new SystemAuthSession();
  }

  getBrowserState(): BrowserStateClient {
    return new BrowserStateClient();
  }

  /** Private file delivery — a recipient's own shares and downloads. */
  getFiles(): ApiScopeClient {
    return new ApiScopeClient(this.requester, ApiPathUtils.filesPath());
  }

  getSystem(): ApiScopeClient {
    return new ApiScopeClient(this.requester, ApiPathUtils.systemPath());
  }

  getAdminUsers(): AdminUserClient {
    return new AdminUserClient(this.requester);
  }

  getPlugin(slug: string): ApiScopeClient {
    return new ApiScopeClient(this.requester, ApiPathUtils.pluginPath(slug));
  }

  getTheme(slug: string): ApiScopeClient {
    return new ApiScopeClient(this.requester, ApiPathUtils.themePath(slug));
  }

  getCollection(slug: string): CollectionScopeClient {
    return new CollectionScopeClient(this.requester, slug);
  }

  /** The signed-in person's own connected apps — the apps they allowed through the consent page. */
  getConnectedApps(): ApiScopeClient {
    return new ApiScopeClient(this.requester, ApiPathUtils.versioned(OAuthPathConstants.API.CONNECTIONS));
  }

  getSettings(): SettingsScopeClient {
    return new SettingsScopeClient(this.requester);
  }
}
