/** Next writes a redirect its proxy makes to the site the visitor is on as a path, not as an absolute address. */
export class DirectLocation {
  /** `location` as a path (with query and fragment) when it names `base`'s own origin; anything else unchanged. */
  static relative(location: string, base: URL): string {
    const target = new URL(location, base);
    return target.origin === base.origin ? `${target.pathname}${target.search}${target.hash}` : location;
  }
}
