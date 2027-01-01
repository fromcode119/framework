import { ReactNode } from 'react';

/** One item of an `ItemList`: a slide, a question, a step. */
export interface IItemListItem {
  id: string;
  /** What the item is called in the list: its own first words, or its number while it has none. */
  title: string;
  /** A quiet line under the title. */
  text?: string;
  /** Address of its picture; '' keeps the picture's place in a list where others have one. */
  picture?: string;
  /** Edited in the row itself, in place of the title: for an item that is one field. */
  control?: ReactNode;
}
