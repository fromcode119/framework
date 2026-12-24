/** What the selling site says about a copy it hands over: where it will answer, and its key. */
export interface IOwnCopyOrder {
  /** The address the copy is for. */
  host: string;
  /** The signed licence that lets the extensions run there, and whose keys they accept. */
  licence: string;
  product: string;
  publicKey: string;
  /** Newer versions of the extensions for a copy that already runs elsewhere: no site and no data in it. */
  updatesOnly?: boolean;
}
