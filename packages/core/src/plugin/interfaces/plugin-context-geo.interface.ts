import { IGeoLocation } from '@core/geo/interfaces/geo-location.interface';
import { IGeoNetwork } from '@core/geo/interfaces/geo-network.interface';

/**
 * The `context.geo` surface of {@link PluginContext}: where an IP address approximately is, and
 * whose network it belongs to.
 *
 * Answered by the platform's IP databases (DB-IP City Lite and ASN Lite, CC BY 4.0), which an operator
 * switches on in Settings → Infrastructure. `null` when it is off, not installed yet, or does not know
 * the address — a caller shows "unknown" and never guesses. City precision at best.
 *
 * A plugin that SHOWS a location or a network credits the source: `attribution()` returns the name, link and licence.
 */
export interface IPluginContextGeo {
  lookup(address: string): Promise<IGeoLocation | null>;
  /** The organisation that runs the address's network — a home or mobile provider, a data centre. */
  network(address: string): Promise<IGeoNetwork | null>;
  /** Whether the network database is installed, so `null` from `network` can be told from "not looked up". */
  networksAvailable(): Promise<boolean>;
  attribution(): Promise<{ name: string; url: string; license: string; licenseUrl: string }>;
}
