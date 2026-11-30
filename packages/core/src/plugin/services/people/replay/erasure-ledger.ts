import fs from 'fs';
import path from 'path';
import { ProjectPaths } from '@core/config/paths';
import { Logger } from '@core/logging';
import type { IErasureRecord } from '@core/plugin/services/people/replay/interfaces/erasure-record.interface';

/**
 * The list of erasures, kept in a FILE beside the database and not in it: restoring an older database
 * would take a table of erasures back with it, which is exactly what this list has to outlive.
 *
 * Append-only, one JSON object per line, so two copies (the live one and one from a newer backup) merge
 * by record id without either losing anything.
 */
export class ErasureLedger {
  static readonly FILE_NAME = 'erasure-ledger.jsonl';
  private static readonly logger = new Logger({ namespace: 'personal-data' });

  constructor(readonly file: string = path.join(ProjectPaths.getDataDir(), ErasureLedger.FILE_NAME)) {}

  /** Every record, oldest first. A line that cannot be read is reported and skipped, never fatal. */
  read(): IErasureRecord[] {
    if (!fs.existsSync(this.file)) return [];
    const records = new Map<string, IErasureRecord>();
    for (const line of fs.readFileSync(this.file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const record = ErasureLedger.parse(line);
      if (record) records.set(record.id, record);
      else ErasureLedger.logger.error(`Unreadable line in ${this.file}; that erasure cannot be applied again.`);
    }
    return [...records.values()].sort((a, b) => a.erasedAt.localeCompare(b.erasedAt));
  }

  append(record: IErasureRecord): void {
    const directory = path.dirname(this.file);
    fs.mkdirSync(directory, { recursive: true });
    const created = !fs.existsSync(this.file);
    // The leading newline closes a line a crash left half written, so it cannot swallow this one.
    fs.appendFileSync(this.file, `\n${JSON.stringify(record)}\n`, { mode: 0o600 });
    // Written by a command run as root inside the container, it must still belong to the api's user.
    if (created && process.getuid?.() === 0) {
      const owner = fs.statSync(directory);
      fs.chownSync(this.file, owner.uid, owner.gid);
    }
  }

  /** Adds the records this ledger does not hold yet and returns them. */
  merge(records: IErasureRecord[]): IErasureRecord[] {
    const added = this.missing(records);
    for (const record of added) this.append(record);
    return added;
  }

  missing(records: IErasureRecord[]): IErasureRecord[] {
    const held = new Set(this.read().map((record) => record.id));
    return records.filter((record) => !held.has(record.id));
  }

  private static parse(line: string): IErasureRecord | null {
    try {
      const value = JSON.parse(line);
      return value?.id && value?.erasedAt && value?.strategies ? value as IErasureRecord : null;
    } catch {
      return null;
    }
  }
}
