import { IOwnCopyState } from '@core/tenant/own-copy/interfaces/own-copy-state.interface';

/** `IOwnCopyState` as a plugin gets it, whatever process it runs in: the status as its plain value. */
export interface IOwnCopyAnswer extends Omit<IOwnCopyState, 'status'> {
  /** An `OwnCopyStatus` value. */
  status: string;
}
