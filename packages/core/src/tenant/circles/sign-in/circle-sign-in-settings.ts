import { CoercionUtils } from '@core/utils/coercion-utils';
import { CircleRecognition } from '@core/enums/circle-recognition.enum';
import { CircleSignInPage } from '@core/enums/circle-sign-in-page.enum';
import { SiteCircleError } from '@core/tenant/circles/site-circle-error';

/** A circle's three sign-in settings, as the console shows them. */
export class CircleSignInSettings {
  constructor(
    readonly page: string,
    /** The site that holds the shared sign-in, and whose page is the common one. */
    readonly siteId: string,
    readonly recognition: string,
  ) {}

  /** A stored circle. Unset columns mean the defaults the console shows: own pages, the first site, at once. */
  static fromRow(row: Record<string, unknown>, siteIds: string[]): CircleSignInSettings {
    const stored = CoercionUtils.toString(row.sign_in_site_id);
    return new CircleSignInSettings(
      String((CircleSignInPage.find(row.sign_in_page) ?? CircleSignInPage.OWN).value),
      siteIds.includes(stored) ? stored : siteIds[0] ?? '',
      String((CircleRecognition.find(row.recognition) ?? CircleRecognition.IMMEDIATE).value),
    );
  }

  /** What a save asks for; anything left out keeps `current`. A value that names nothing is refused. */
  static fromInput(input: Record<string, unknown>, current: CircleSignInSettings, siteIds: string[]): CircleSignInSettings {
    const page = input.signInPage === undefined ? CircleSignInPage.find(current.page) : CircleSignInPage.find(input.signInPage);
    const recognition = input.recognition === undefined ? CircleRecognition.find(current.recognition) : CircleRecognition.find(input.recognition);
    if (!page || !recognition) throw new SiteCircleError('Unknown sign-in setting.', 400);
    const asked = input.signInSiteId === undefined ? '' : CoercionUtils.toString(input.signInSiteId);
    if (asked && !siteIds.includes(asked)) throw new SiteCircleError('The sign-in address must be one of the circle\'s sites.', 400);
    const kept = siteIds.includes(current.siteId) ? current.siteId : siteIds[0] ?? '';
    return new CircleSignInSettings(String(page.value), asked || kept, String(recognition.value));
  }

  get isCommonPage(): boolean {
    return this.page === CircleSignInPage.COMMON.value;
  }

  toRow(): Record<string, string> {
    return { sign_in_page: this.page, sign_in_site_id: this.siteId, recognition: this.recognition };
  }
}
