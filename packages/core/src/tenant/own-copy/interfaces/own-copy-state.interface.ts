import { OwnCopyStatus } from '@core/tenant/own-copy/own-copy-status';

/** How far a workspace's own copy is. */
export interface IOwnCopyState {
  status: OwnCopyStatus;
  host: string;
  /** When it was asked for, and when it was ready. ISO, '' while it is not. */
  askedAt: string;
  readyAt: string;
  /** The package's size in bytes; 0 until it is ready. */
  bytes: number;
  /** The package holds only the newer extensions: no site and no data. */
  updatesOnly: boolean;
}
