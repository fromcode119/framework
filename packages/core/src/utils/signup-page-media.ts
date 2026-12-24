import { SystemConstants } from '@core/constants/system.constants';
import { SignupPageMediaList } from '@core/constants/signup-page-media-list';
import { MediaPickerAsset } from '@core/utils/media-picker-asset';

/** Turns the sign-up page's picked media into the addresses the storefront can load. */
export class SignupPageMedia {
  static async resolve(
    db: { findOne(table: string, where: Record<string, unknown>): Promise<any> },
    settings: Record<string, string>,
    themeSlug: string,
  ): Promise<Record<string, string>> {
    const path = (value: unknown) => MediaPickerAsset.sitePath(db, value, async () => themeSlug || null);
    const out = { ...settings };
    const logo = SystemConstants.META_KEY.SIGNUP_PAGE_LOGO;
    const images = SystemConstants.META_KEY.SIGNUP_PAGE_IMAGES;
    if (out[logo]) out[logo] = await path(out[logo]);
    if (out[images]) out[images] = JSON.stringify((await Promise.all(SignupPageMediaList.of(out[images]).map(path))).filter(Boolean));
    return out;
  }
}
