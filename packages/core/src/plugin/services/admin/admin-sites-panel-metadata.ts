import { CapabilityScope } from '@core/enums/capability-scope.enum';
import { AppPathConstants } from '@core/constants/app-path.constants';
import type { ISecondaryPanelItemManifest } from '@core/interfaces/secondary-panel-item-manifest.interface';

/**
 * The Sites panel: the list of sites, their circles, and the two doors that add another site.
 *
 * Every entry is the PLATFORM's, so every entry is withheld inside a site: the sub-nav once offered
 * "All sites", "New site" and "Import a site" under one customer's name. A page that exists has an
 * entry here — import once had none and could only be reached by typing its address.
 *
 * Export is deliberately NOT here: it is an action on a specific site, not a destination, and its
 * results are listed under Settings -> Backups.
 */
export class AdminSitesPanelMetadata {
  static items(): ISecondaryPanelItemManifest[] {
    return [
      {
        id: 'sites-list',
        label: 'All sites',
        path: AppPathConstants.ADMIN.SITES.ROOT,
        sourcePaths: [AppPathConstants.ADMIN.SITES.ROOT],
        icon: 'Globe',
        scope: CapabilityScope.SELF,
        priority: 10,
        requiredRoles: ['admin'],
        platformScopeOnly: true,
      },
      {
        id: 'sites-circles',
        label: 'Circles',
        path: AppPathConstants.ADMIN.SITES.CIRCLES,
        sourcePaths: [AppPathConstants.ADMIN.SITES.ROOT],
        icon: 'Link',
        scope: CapabilityScope.SELF,
        priority: 15,
        requiredRoles: ['admin'],
        platformScopeOnly: true,
      },
      {
        id: 'sites-new',
        label: 'New site',
        path: AppPathConstants.ADMIN.SITES.NEW,
        sourcePaths: [AppPathConstants.ADMIN.SITES.ROOT],
        icon: 'Plus',
        scope: CapabilityScope.SELF,
        priority: 20,
        requiredRoles: ['admin'],
        platformScopeOnly: true,
      },
      {
        id: 'sites-import',
        label: 'Import a site',
        path: AppPathConstants.ADMIN.SITES.IMPORT,
        sourcePaths: [AppPathConstants.ADMIN.SITES.ROOT],
        icon: 'Upload',
        scope: CapabilityScope.SELF,
        priority: 30,
        requiredRoles: ['admin'],
        platformScopeOnly: true,
      },
    ];
  }
}
