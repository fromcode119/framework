/** Which part of one address a site has: its own path on it, and the paths of the sites shown under this one's address. */
export interface ISharedAddress {
  /** `/de` for a site shown at `example.com/de`; '' for a site on an address of its own. */
  path: string;
  /** The paths of the sites shown under this site's address; empty when there are none. */
  shows: string[];
}
