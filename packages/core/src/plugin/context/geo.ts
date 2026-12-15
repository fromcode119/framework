import { GeoIpLookup } from '@core/geo/geo-ip-lookup';
import { GeoDatabaseSource } from '@core/geo/geo-database-source';
import { IPluginContextGeo } from '@core/plugin/interfaces/plugin-context-geo.interface';

/**
 * `context.geo` — see {@link IPluginContextGeo}.
 *
 * Built on the HOST in both worlds: an isolated plugin asks over RPC and receives the place or the network,
 * never the database files. They are present only while the operator has lookups switched on.
 */
export class GeoContextProxy {
  static createGeoProxy(): IPluginContextGeo {
    return {
      lookup: async (address: string) => GeoIpLookup.shared.lookup(address),
      network: async (address: string) => GeoIpLookup.shared.network(address),
      networksAvailable: async () => GeoIpLookup.shared.networksAvailable(),
      attribution: async () => GeoDatabaseSource.attribution(),
    };
  }
}
