/** A circle: sites that share one account and one sign-in. */
export class SiteCircle {
  constructor(
    readonly id: string,
    readonly name: string,
    readonly siteIds: string[],
  ) {}

  toJSON(): { id: string; name: string; siteIds: string[] } {
    return { id: this.id, name: this.name, siteIds: [...this.siteIds] };
  }
}
