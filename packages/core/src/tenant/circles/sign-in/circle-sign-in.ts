import type { TenantRecord } from '@core/tenant/tenant-record';
import type { CircleSignInSettings } from '@core/tenant/circles/sign-in/circle-sign-in-settings';

/** The shared sign-in as one of its sites sees it. */
export class CircleSignIn {
  constructor(
    readonly circleId: string,
    readonly settings: CircleSignInSettings,
    readonly site: TenantRecord,
    /** The site that holds the shared sign-in. */
    readonly hub: TenantRecord,
    private readonly sites: TenantRecord[],
  ) {}

  get isHub(): boolean {
    return this.site.id === this.hub.id;
  }

  /** Another open site of the same circle, or null: the only hosts a visitor is ever sent to. */
  sibling(siteId: string): TenantRecord | null {
    return this.sites.find((site) => site.id === siteId && site.id !== this.site.id) ?? null;
  }
}
