import fs from 'fs';
import { Reader } from 'mmdb-lib';
import { NetworkAddressUtils } from '@core/security/network-address-utils';
import { GeoDatabaseKind } from '@core/geo/enums/geo-database-kind.enum';
import { GeoDatabaseStore } from '@core/geo/geo-database-store';

/**
 * Reads one installed IP database.
 *
 * The file is read once per process and re-read when a newer edition replaces it (its modification
 * time changes; checked at most once a minute).
 */
export class GeoDatabaseReader {
  private static readonly RECHECK_MS = 60_000;

  private reader: Reader<any> | null = null;
  private loadedMtime = 0;
  private checkedAt = 0;

  constructor(private readonly store: GeoDatabaseStore, private readonly kind: GeoDatabaseKind) {}

  /** The record for a public address, or `null`: no database, a private address, or one it does not know. */
  record(address: unknown): any | null {
    const ip = NetworkAddressUtils.normalize(address);
    if (!ip || !NetworkAddressUtils.isPublic(ip)) return null;
    try {
      return this.current()?.get(ip) ?? null;
    } catch {
      return null;
    }
  }

  /** Whether the database is installed and readable in this process. */
  available(): boolean {
    return this.current() !== null;
  }

  private current(): Reader<any> | null {
    const now = Date.now();
    if (this.reader && now - this.checkedAt < GeoDatabaseReader.RECHECK_MS) return this.reader;
    this.checkedAt = now;
    try {
      const file = this.store.pathOf(this.kind);
      const mtime = fs.statSync(file).mtimeMs;
      if (this.reader && mtime === this.loadedMtime) return this.reader;
      this.reader = new Reader(fs.readFileSync(file));
      this.loadedMtime = mtime;
    } catch {
      this.reader = null;
      this.loadedMtime = 0;
    }
    return this.reader;
  }
}
