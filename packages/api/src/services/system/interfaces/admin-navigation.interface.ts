/** The console's menu in one scope, and the paths withheld from it (see `AdminNavigationScopeFilter`). */
export interface IAdminNavigation {
  menu: unknown[];
  secondaryPanel: unknown;
  siteScopedPaths: string[];
  platformScopedPaths: string[];
}
