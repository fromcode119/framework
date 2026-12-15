import { GeoDatabaseKind } from '@core/geo/enums/geo-database-kind.enum';
import { GeoDatabaseReader } from '@core/geo/geo-database-reader';
import { GeoDatabaseStore } from '@core/geo/geo-database-store';
import { IGeoLocation } from '@core/geo/interfaces/geo-location.interface';
import { IGeoNetwork } from '@core/geo/interfaces/geo-network.interface';

/**
 * Looks an address up in the installed databases — `context.geo.lookup` and `context.geo.network` for
 * plugins.
 *
 * No database, a private address or an address the database does not know all answer `null`: a caller
 * shows "unknown", never a guessed place or network.
 */
export class GeoIpLookup {
  private readonly cities: GeoDatabaseReader;
  private readonly networks: GeoDatabaseReader;

  constructor(store: GeoDatabaseStore = new GeoDatabaseStore()) {
    this.cities = new GeoDatabaseReader(store, GeoDatabaseKind.CITY);
    this.networks = new GeoDatabaseReader(store, GeoDatabaseKind.NETWORK);
  }

  /** The shared lookup for this process. */
  static readonly shared = new GeoIpLookup();

  lookup(address: unknown): IGeoLocation | null {
    const record = this.cities.record(address);
    const countryCode = String(record?.country?.iso_code ?? '').toUpperCase();
    if (!countryCode) return null;
    return {
      countryCode,
      country: String(record?.country?.names?.en ?? ''),
      region: String(record?.subdivisions?.[0]?.names?.en ?? ''),
      city: String(record?.city?.names?.en ?? ''),
    };
  }

  network(address: unknown): IGeoNetwork | null {
    const record = this.networks.record(address);
    const name = String(record?.autonomous_system_organization ?? '').trim();
    if (!name) return null;
    return { number: Number(record.autonomous_system_number) || 0, name };
  }

  /** Whether a city database is installed and readable in this process. */
  available(): boolean {
    return this.cities.available();
  }

  /** Whether a network database is installed and readable in this process. */
  networksAvailable(): boolean {
    return this.networks.available();
  }
}
