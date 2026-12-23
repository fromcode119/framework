/** One extension a sold site runs, as the seller needs it to issue a key. */
export interface IOwnCopyExtension {
  slug: string;
  name: string;
  version: string;
  /** Its handed-over copy runs only with a key (`keyWhenHandedOver` in its manifest). */
  needsKey: boolean;
}
