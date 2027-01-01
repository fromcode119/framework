import { AppPathConstants } from '@fromcode119/core/client';

/** The address of "Who sees what" that opens one feature's choice, and reading it back. */
export class FeaturePageLink {
  private static readonly PARAM = 'feature';
  static readonly PAGE = AppPathConstants.ADMIN.SETTINGS.FEATURES;

  static to(id: string): string {
    return `${FeaturePageLink.PAGE}?${new URLSearchParams({ [FeaturePageLink.PARAM]: id })}`;
  }

  /** The feature the open address names, taken off it: a reload afterwards is the plain page again. */
  static take(): string {
    const url = new URL(window.location.href);
    const id = url.searchParams.get(FeaturePageLink.PARAM) ?? '';
    if (id) {
      url.searchParams.delete(FeaturePageLink.PARAM);
      window.history.replaceState(window.history.state, '', url);
    }
    return id;
  }
}
