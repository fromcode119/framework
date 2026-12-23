import { IConsoleMenuColumn } from '@/app/interfaces/console-menu-column.interface';

/** Everything the big search looks for pages in. */
export interface IPaletteSources {
  menus: { site: IConsoleMenuColumn | null; platform: any[] | null };
  siteRows: any[];
  collections: any[] | undefined;
  siteMount: string;
  platformMount: string;
}
