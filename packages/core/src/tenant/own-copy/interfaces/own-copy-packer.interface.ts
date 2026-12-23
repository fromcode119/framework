import { IOwnCopyOrder } from '@core/tenant/own-copy/interfaces/own-copy-order.interface';

/** Builds the package of one workspace; given by the api, which owns the site export. */
export interface IOwnCopyPacker {
  /** Writes the package into the workspace's own folder and answers its name there. */
  pack(workspaceId: string, order: IOwnCopyOrder): Promise<{ file: string; bytes: number }>;
  /** Removes a package of the workspace that a newer one replaced. */
  remove(workspaceId: string, file: string): void;
}
