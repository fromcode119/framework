import { ClientRuntimeConstants } from '@core/constants/client-runtime.constants';

/** A site shown under a path of another site's address (`example.com/de`), see `SitePublicAddress`. */
export class SitePathConstants {
  /** `<html>` attribute the gateway writes the path into, for the browser code that builds addresses. */
  static readonly ATTRIBUTE = `${ClientRuntimeConstants.ATTRIBUTE_PREFIX}site-path` as const;

  /**
   * Files every site of the deployment shares, addressed the same from every site: a module asked for
   * under two addresses would run twice.
   */
  static readonly SHARED_ROOTS = ['/fc-runtime/', '/_next/'] as const;
}
