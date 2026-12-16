import { Enum } from '@fromcode119/react-class-components/lang';

/**
 * The two databases the platform keeps while IP lookups are on: where an address is, and whose network
 * it belongs to. Both come from DB-IP, monthly, in the same format and under the same licence.
 */
export class GeoDatabaseKind extends Enum {
  static readonly CITY = new GeoDatabaseKind('city', 'dbip-city-lite');
  static readonly NETWORK = new GeoDatabaseKind('network', 'dbip-asn-lite');

  private constructor(value: string, readonly publishedName: string) {
    super(value);
  }

  /** The file it is kept in, beside the other. */
  get file(): string {
    return `${this.value}.mmdb`;
  }
}
