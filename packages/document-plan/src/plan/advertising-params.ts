/**
 * Query parameters an advertisement, a mailing or a social network adds to a link to tell its owner where the visit
 * came from. They are read in the visitor's browser, from its address bar; the page itself is the same with and without
 * them. So a document is drawn as if they were not there, and one kept copy serves every such link. A redirect still
 * carries them on: it answers with the query as the visitor sent it.
 */
export class AdvertisingParams {
  private static readonly PREFIX = 'utm_';

  private static readonly NAMES = new Set([
    'fbclid', 'igsh', 'igshid', 'gclid', 'gbraid', 'wbraid', 'dclid', 'gad_source', 'gad_campaignid', 'srsltid', '_gl', 'msclkid',
    'ttclid', 'twclid', 'li_fat_id', 'epik', 'sccid', 'rdt_cid', 'yclid', 'mc_cid', 'mc_eid',
  ]);

  static has(name: string): boolean {
    const key = name.toLowerCase();
    return key.startsWith(AdvertisingParams.PREFIX) || AdvertisingParams.NAMES.has(key);
  }

  /** The query string (`?a=1`, or empty) without them; as it was sent when it has none. */
  static without(search: string): string {
    const params = new URLSearchParams(search);
    const added = [...new Set(params.keys())].filter((name) => AdvertisingParams.has(name));
    if (!added.length) return search;
    for (const name of added) params.delete(name);
    const rest = params.toString();
    return rest ? `?${rest}` : '';
  }
}
