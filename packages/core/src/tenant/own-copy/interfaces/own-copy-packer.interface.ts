import { IOwnCopyOrder } from '@core/tenant/own-copy/interfaces/own-copy-order.interface';

/** Builds the package of one workspace; given by the api, which owns the site export. */
export interface IOwnCopyPacker {
  /** Writes the package and answers where it is. */
  pack(workspaceId: string, order: IOwnCopyOrder): Promise<{ file: string; bytes: number }>;
}
