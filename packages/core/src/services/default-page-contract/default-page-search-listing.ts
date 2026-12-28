import { PublicListing } from '@core/public-listing/public-listing';
import { IPluginDefaultPageContractCreatePayload } from '@core/default-page-contract/interfaces/plugin-default-page-contract-create-payload.interface';

/**
 * How a page a plugin creates is found. A page only an email leads to says nothing to a visitor from a search: it is
 * out of every list, and search engines are asked to leave it out. Any other page is listed as its collection says.
 */
export class DefaultPageSearchListing {
  static of(payload: IPluginDefaultPageContractCreatePayload, fieldNames: ReadonlySet<string>): Record<string, unknown> {
    if (!payload.emailOnly) return {};
    return {
      ...(fieldNames.has(PublicListing.FIELD) ? { [PublicListing.FIELD]: PublicListing.HIDDEN.value } : {}),
      ...(fieldNames.has('metaRobots') ? { metaRobots: 'noindex,follow' } : {}),
    };
  }
}
