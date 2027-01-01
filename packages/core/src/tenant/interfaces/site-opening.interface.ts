import { ISiteOpeningStage } from '@core/tenant/interfaces/site-opening-stage.interface';

/** Whether visitors can open a site, and, while they cannot, what is said about the work on it. */
export interface ISiteOpening {
  open: boolean;
  /** Closed because its buyer's plan ended, not because it is being built. */
  closed: boolean;
  /** When it was closed, and when it was archived after that, as ISO moments; '' for neither. */
  closedAt: string;
  archivedAt: string;
  /** The operator's own line on what is being worked on; '' for none. */
  message: string;
  /** When it is promised to be ready, as an ISO moment; '' when nobody promised one. */
  readyAt: string;
  stages: ISiteOpeningStage[];
}
