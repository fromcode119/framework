import { ReactNode } from 'react';

/** Something a `LinkField` can point at. */
export interface ILinkFieldTarget {
  /** What is stored when it is chosen. */
  value: string;
  title: string;
  /** Its address, shown at the row's end. */
  address?: string;
  /** The heading it is listed under, and what the chosen link is called beside its title: Page, Product. */
  kind: string;
  icon?: ReactNode;
}
