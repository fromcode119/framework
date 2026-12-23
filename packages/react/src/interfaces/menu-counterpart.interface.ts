import { IMenuItem } from '@react/interfaces/menu-item.interface';
import { ISecondaryPanelState } from '@react/interfaces/secondary-panel-state.interface';

/**
 * The console's menu in the other scope than the open page's: the platform's pages while a site's page is
 * open, the site's own while a platform page is. The two are drawn in one column.
 */
export interface IMenuCounterpart {
  menu: IMenuItem[];
  secondaryPanel: ISecondaryPanelState;
}
