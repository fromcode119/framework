import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PersonalDataErasureService } from '@core/plugin/services/people/personal-data-erasure-service';
import { PersonalDataRegistry } from '@core/plugin/services/people/personal-data-registry';
import { ErasureLedger } from '@core/plugin/services/people/replay/erasure-ledger';
import { ErasureReplayService } from '@core/plugin/services/people/replay/erasure-replay-service';

const EMAIL = 'subject@example.invalid';
const CREATED = '2026-01-02T03:04:05.000Z';

const matches = (row: any, where: any) => Object.entries(where).every(([k, v]) => String(row[k] ?? row[k.replace(/_(\w)/g, (_m, c) => c.toUpperCase())]) === String(v));

const makeDb = (tables: Record<string, any[]>) => {
  const db: any = {
    tables,
    dialect: 'sqlite',
    withPlatformAdmin: async (fn: () => Promise<unknown>) => fn(),
    findOne: async (table: string, where: any) => (db.tables[table] ?? []).find((row: any) => matches(row, where)) ?? null,
    find: async (table: string, opts: any) => (db.tables[table] ?? []).filter((row: any) => matches(row, opts?.where ?? {})),
    insert: async (table: string, row: any) => { (db.tables[table] ??= []).push({ ...row }); },
    update: async (table: string, where: any, patch: any) => {
      for (const row of db.tables[table] ?? []) if (matches(row, where)) Object.assign(row, patch);
    },
    delete: async (table: string, where: any) => {
      db.tables[table] = (db.tables[table] ?? []).filter((row: any) => !matches(row, where));
    },
  };
  return db;
};

/** What a backup taken before the erasure holds. */
const backup = () => ({
  users: [{ id: 7, email: EMAIL, username: EMAIL, password: 'old-hash', createdAt: CREATED }],
  people: [{ id: 3, email: EMAIL, userId: 7, createdAt: CREATED }],
});

describe('erasures applied again after a restore', () => {
  let directory: string;
  let ledger: ErasureLedger;
  let files: Set<string>;
  const eraseNotes = vi.fn();
  const lock = vi.fn(async () => undefined);

  const registerNotes = () => PersonalDataRegistry.register(
    { pluginSlug: 'notes', key: 'notes', label: 'Notes', fields: ['body'], strategies: ['delete'], defaultStrategy: 'delete', namespace: 'x', methods: { export: 'e', erase: 'd' } } as any,
    { exportSubject: async () => [], eraseSubject: eraseNotes as any },
  );

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'erasure-'));
    ledger = new ErasureLedger(path.join(directory, ErasureLedger.FILE_NAME));
    files = new Set(['photo.jpg']);
    lock.mockClear();
    eraseNotes.mockReset().mockImplementation(async (subject: any) => {
      if (subject.email === EMAIL) files.delete('photo.jpg');
      return { strategy: 'delete', erased: 1, anonymised: 0, retained: 0, remaining: 0 };
    });
    PersonalDataRegistry.clear();
    registerNotes();
  });

  afterEach(() => { PersonalDataRegistry.clear(); fs.rmSync(directory, { recursive: true, force: true }); });

  const deleteLive = async () => {
    const live = makeDb(backup());
    await new PersonalDataErasureService(live, ledger).eraseAll({ email: EMAIL, userId: 7 }, { signInLocked: true });
    return live;
  };

  it('writes ids and dates only — nothing that says who the person was', async () => {
    await deleteLive();
    const text = fs.readFileSync(ledger.file, 'utf8');
    expect(text).not.toContain('subject');
    expect(ledger.read()[0]).toMatchObject({
      userId: '7', accountCreatedAt: CREATED, persons: [{ id: '3', createdAt: CREATED }], signInLocked: true,
    });
  });

  it('erases the restored account, its plugin data and files again, and locks its password', async () => {
    await deleteLive();
    files.add('photo.jpg');
    eraseNotes.mockClear();
    const restored = makeDb(backup());

    expect(await new ErasureReplayService(restored, lock, ledger).run()).toEqual({ replayed: 1, pending: 0 });

    expect(restored.tables.users[0].email).toContain('@deleted.invalid');
    expect(restored.tables.people).toHaveLength(0);
    expect(eraseNotes).toHaveBeenCalledTimes(1);
    expect(files.size).toBe(0);
    expect(lock).toHaveBeenCalledWith('7');
  });

  it('does nothing on the database that already had the erasure', async () => {
    const live = await deleteLive();
    eraseNotes.mockClear();

    expect(await new ErasureReplayService(live, lock, ledger).run()).toEqual({ replayed: 0, pending: 0 });
    expect(eraseNotes).not.toHaveBeenCalled();
    expect(lock).not.toHaveBeenCalled();
  });

  it('runs only once on a restored database', async () => {
    await deleteLive();
    const restored = makeDb(backup());
    await new ErasureReplayService(restored, lock, ledger).run();
    eraseNotes.mockClear();

    await new ErasureReplayService(restored, lock, ledger).run();
    expect(eraseNotes).not.toHaveBeenCalled();
  });

  it('never touches another person who got the same id after the restore', async () => {
    await deleteLive();
    eraseNotes.mockClear();
    const other = { id: 7, email: 'new@example.invalid', username: 'new', createdAt: '2026-11-30T00:00:00.000Z' };
    const restored = makeDb({ users: [{ ...other }], people: [] });

    await new ErasureReplayService(restored, lock, ledger).run();

    expect(restored.tables.users[0]).toEqual(other);
    expect(eraseNotes).not.toHaveBeenCalled();
    expect(lock).not.toHaveBeenCalled();
  });

  it('keeps the account until a missing plugin is back, then finishes', async () => {
    await deleteLive();
    eraseNotes.mockClear();
    PersonalDataRegistry.clear();
    const restored = makeDb(backup());
    const replay = new ErasureReplayService(restored, lock, ledger);

    expect(await replay.run()).toEqual({ replayed: 0, pending: 1 });
    expect(restored.tables.users[0].email).toBe(EMAIL);
    expect(lock).toHaveBeenCalled();

    registerNotes();
    expect(await replay.run()).toEqual({ replayed: 1, pending: 0 });
    expect(eraseNotes).toHaveBeenCalledWith(expect.objectContaining({ email: EMAIL }), 'delete');
    expect(restored.tables.users[0].email).toContain('@deleted.invalid');
  });

  it('retries a plugin that failed', async () => {
    await deleteLive();
    eraseNotes.mockRejectedValueOnce(new Error('down'));
    const restored = makeDb(backup());
    const replay = new ErasureReplayService(restored, lock, ledger);

    expect((await replay.run()).pending).toBe(1);
    expect((await replay.run()).pending).toBe(0);
    expect(restored.tables.users[0].email).toContain('@deleted.invalid');
  });

  it('keeps the account when one of the framework\'s own steps fails, so the retry can still find the rows', async () => {
    await deleteLive();
    const restored = makeDb({ ...backup(), _system_email_log: [{ id: 1, to_address: EMAIL }] });
    const remove = restored.delete;
    restored.delete = async (table: string, where: any) => {
      if (table === '_system_email_log') throw new Error('down');
      return remove(table, where);
    };
    const replay = new ErasureReplayService(restored, lock, ledger);

    expect((await replay.run()).pending).toBe(1);
    expect(restored.tables.users[0].email).toBe(EMAIL);

    restored.delete = remove;
    expect((await replay.run()).pending).toBe(0);
    expect(restored.tables._system_email_log).toHaveLength(0);
    expect(restored.tables.users[0].email).toContain('@deleted.invalid');
  });

  it('merges a newer copy of the ledger without losing or repeating a record', async () => {
    await deleteLive();
    const older = new ErasureLedger(path.join(directory, 'older.jsonl'));
    fs.writeFileSync(older.file, '{"half');

    expect(older.merge(ledger.read())).toHaveLength(1);
    expect(older.merge(ledger.read())).toHaveLength(0);
    expect(older.read()).toEqual(ledger.read());
  });
});
