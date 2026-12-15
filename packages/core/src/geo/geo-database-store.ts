import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import zlib from 'zlib';
import { ProjectPaths } from '@core/config/paths';
import { GeoDatabaseKind } from '@core/geo/enums/geo-database-kind.enum';
import { GeoDatabaseSource } from '@core/geo/geo-database-source';
import { IGeoDatabaseState } from '@core/geo/interfaces/geo-database-state.interface';

/**
 * The IP-location database on disk: `<data>/geo/`.
 *
 * One file per database (`city.mmdb`, `network.mmdb`), replaced atomically (written beside it, then
 * renamed), so a process reading it never sees half a file; and `state.json`, which records the
 * installed editions and the last attempt.
 * `<data>` is shared by the api and the extension host, so the api downloads and both read.
 */
export class GeoDatabaseStore {
  private static readonly STATE = 'state.json';

  constructor(private readonly directory: string = path.join(ProjectPaths.getDataDir(), 'geo')) {}

  get databasePath(): string {
    return this.pathOf(GeoDatabaseKind.CITY);
  }

  pathOf(kind: GeoDatabaseKind): string {
    return path.join(this.directory, kind.file);
  }

  /** What is on disk for one database: its edition and when it was installed, both empty when there is no file. */
  installed(kind: GeoDatabaseKind): { edition: string; installedAt: string; sizeBytes: number } {
    const sizeBytes = this.sizeBytes(kind);
    if (!fs.existsSync(this.pathOf(kind))) return { edition: '', installedAt: '', sizeBytes: 0 };
    const state = this.readState();
    return kind === GeoDatabaseKind.NETWORK
      ? { edition: state.networkEdition, installedAt: state.networkInstalledAt, sizeBytes }
      : { edition: state.edition, installedAt: state.installedAt, sizeBytes };
  }

  /** Delete one database. Answers whether there was one. */
  remove(kind: GeoDatabaseKind): boolean {
    if (!fs.existsSync(this.pathOf(kind))) return false;
    fs.rmSync(this.pathOf(kind), { force: true });
    this.record(kind, '', '');
    return true;
  }

  private record(kind: GeoDatabaseKind, edition: string, installedAt: string): void {
    this.writeState(kind === GeoDatabaseKind.NETWORK
      ? { networkEdition: edition, networkInstalledAt: installedAt }
      : { edition, installedAt });
  }

  /** The recorded state, or an empty one. Never throws: an unreadable state reads as "nothing installed". */
  readState(): IGeoDatabaseState {
    const empty: IGeoDatabaseState = { edition: '', installedAt: '', networkEdition: '', networkInstalledAt: '', lastCheckedAt: '', lastError: '' };
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(this.directory, GeoDatabaseStore.STATE), 'utf8'));
      return { ...empty, ...parsed };
    } catch {
      return empty;
    }
  }

  writeState(patch: Partial<IGeoDatabaseState>): void {
    fs.mkdirSync(this.directory, { recursive: true });
    const next = { ...this.readState(), ...patch };
    const target = path.join(this.directory, GeoDatabaseStore.STATE);
    fs.writeFileSync(`${target}.tmp`, JSON.stringify(next, null, 2));
    fs.renameSync(`${target}.tmp`, target);
  }

  private sizeBytes(kind: GeoDatabaseKind): number {
    try {
      return fs.statSync(this.pathOf(kind)).size;
    } catch {
      return 0;
    }
  }

  /**
   * Download `edition`, gunzip it to a temporary file and move it into place. Throws with the HTTP status
   * for an edition that is not published (DB-IP answers 404 until the month's file exists).
   */
  async install(edition: string, fetcher: typeof fetch = fetch, kind: GeoDatabaseKind = GeoDatabaseKind.CITY): Promise<void> {
    const response = await fetcher(GeoDatabaseSource.downloadUrl(edition, kind));
    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status} for edition ${edition}`);
    }
    fs.mkdirSync(this.directory, { recursive: true });
    const temporary = `${this.pathOf(kind)}.${process.pid}.download`;
    try {
      await pipeline(Readable.fromWeb(response.body as any), zlib.createGunzip(), fs.createWriteStream(temporary));
      fs.renameSync(temporary, this.pathOf(kind));
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    this.record(kind, edition, new Date().toISOString());
  }
}
