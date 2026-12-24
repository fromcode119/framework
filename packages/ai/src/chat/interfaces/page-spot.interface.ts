import { IPageSwap } from '@ai/chat/interfaces/page-swap.interface';

/** A place on the page that says a wanted value, and how it takes another one. */
export interface IPageSpot {
  element: HTMLElement;
  swap: (after: string) => IPageSwap;
}
