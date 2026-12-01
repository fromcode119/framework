import type { CircleSignInSettings } from '@core/tenant/circles/sign-in/circle-sign-in-settings';

/** A circle: sites that share one account and one sign-in. */
export class SiteCircle {
  constructor(
    readonly id: string,
    readonly name: string,
    readonly siteIds: string[],
    readonly signIn: CircleSignInSettings,
  ) {}

  toJSON(): { id: string; name: string; siteIds: string[]; signInPage: string; signInSiteId: string; recognition: string } {
    const { page, siteId, recognition } = this.signIn;
    return { id: this.id, name: this.name, siteIds: [...this.siteIds], signInPage: page, signInSiteId: siteId, recognition };
  }
}
