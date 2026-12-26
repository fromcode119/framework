import fs from 'fs';
import { NetworkAddressUtils } from '@core/security/network-address-utils';
import { GeoDatabaseKind } from '@core/geo/enums/geo-database-kind.enum';
import { GeoDatabaseStore } from '@core/geo/geo-database-store';
import { MmdbFile } from '@core/geo/mmdb/mmdb-file';

/**
 * Reads one installed IP database.
 *
 * The file is opened once per process and opened again when a newer edition replaces it (its modification
 * time changes; checked at most once a minute). It stays on disk: see {@link MmdbFile}.
 */
export class GeoDatabaseReader {
  private static readonly RECHECK_MS = 60_000;

  private reader: MmdbFile | null = null;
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

  private current(): MmdbFile | null {
    const now = Date.now();
    if (this.reader && now - this.checkedAt < GeoDatabaseReader.RECHECK_MS) return this.reader;
    this.checkedAt = now;
    try {
      const file = this.store.pathOf(this.kind);
      const mtime = fs.statSync(file).mtimeMs;
      if (this.reader && mtime === this.loadedMtime) return this.reader;
      const opened = new MmdbFile(file);
      this.reader?.close();
      this.reader = opened;
      this.loadedMtime = mtime;
    } catch {
      this.reader?.close();
      this.reader = null;
      this.loadedMtime = 0;
    }
    return this.reader;
  }
}
