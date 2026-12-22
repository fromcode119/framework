import { IBackLink } from '@/components/collection/edit/interfaces/back-link.interface';

export interface IBackLinkAnswer {
  link: IBackLink;
  docs: any[];
  total: number;
  /** Why they could not be read; empty when they were. */
  failed: string;
}
