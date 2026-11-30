import { describe, expect, it } from 'vitest';
import { PersonalDataSignInRecords } from '@core/plugin/services/people/personal-data-sign-in-records';
import { PersonalDataSubjectReader } from '@core/plugin/services/people/personal-data-subject-reader';
import { RequestContextUtils } from '@core/context/request-context';

const makeDb = (keys: Record<string, string>, memberships: any[] = []) => {
  const meta = new Map(Object.entries(keys));
  const db: any = {
    meta,
    withPlatformAdmin: async (fn: () => Promise<unknown>) => fn(),
    findOne: async () => ({ id: 7, email: 'ana@example.invalid' }),
    find: async (table: string, options: any) => {
      if (table === '_system_tenant_memberships') return memberships;
      const prefix = options.where.key.startsWith;
      return [...meta].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value }));
    },
    delete: async (_table: string, where: any) => { meta.delete(where.key); },
  };
  return db;
};

const SUBJECT = { email: 'ana@example.invalid', userId: 7 };
const erase = (db: any) => new PersonalDataSignInRecords(db, new PersonalDataSubjectReader(db)).erase(SUBJECT, 'delete');

describe('PersonalDataSignInRecords', () => {
  it('removes the account rows, the counters for its address and the tokens naming it', async () => {
    const db = makeDb({
      'user:7:password_history': '[]',
      'auth:login_throttle:ana@example.invalid|1.2.3.4': '{}',
      'auth:password_reset_request:ana@example.invalid': '{}',
      'auth:password_reset_token:aaa': JSON.stringify({ userId: 7 }),
      'auth:email_change_token:bbb': JSON.stringify({ userId: 9, oldEmail: 'Ana@example.invalid' }),
      'user:70:password_history': '[]',
      'auth:password_reset_request:ana@example.invalid.other': '{}',
      'auth:api_token:ccc': JSON.stringify({ userId: 70 }),
    });

    const outcome = await erase(db);

    expect(outcome.erased).toBe(5);
    expect([...db.meta.keys()]).toEqual([
      'user:70:password_history', 'auth:password_reset_request:ana@example.invalid.other', 'auth:api_token:ccc',
    ]);
  });

  it('keeps them while another site still holds the account', async () => {
    const db = makeDb({ 'user:7:password_history': '[]' }, [{ tenant_id: 'a' }, { tenant_id: 'b' }]);

    const outcome = await RequestContextUtils.storage.run({ tenantId: 'a' } as never, () => erase(db));

    expect(outcome).toMatchObject({ erased: 0, retained: 1 });
    expect(db.meta.size).toBe(1);
  });
});
