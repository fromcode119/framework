import { describe, it, expect } from 'vitest';
import { SignupProfile } from '@api/controllers/auth/signup-profile';

const profile = (phone: string | null, birth: string | null) =>
  new SignupProfile(null as never, async (key) => (key === 'signup_phone_field' ? phone : birth), () => new Date('2026-12-24T12:00:00Z'));

describe('SignupProfile', () => {
  it('asks for nothing on a site that has not turned the fields on', async () => {
    expect(await profile(null, null).refusal({ phone: 'not a phone', birthDate: 'x' })).toBeNull();
  });

  it('refuses a missing required field and an unreal value', async () => {
    expect((await profile('required', 'off').refusal({}))?.code).toBe('phoneRequired');
    expect((await profile('optional', 'off').refusal({ phone: 'call me' }))?.code).toBe('phoneInvalid');
    expect((await profile('off', 'required').refusal({}))?.code).toBe('birthDateRequired');
    expect((await profile('off', 'optional').refusal({ birthDate: '1990-02-30' }))?.code).toBe('birthDateInvalid');
    expect((await profile('off', 'optional').refusal({ birthDate: '2030-01-01' }))?.code).toBe('birthDateInvalid');
  });

  it('writes on the person only after the email is verified', async () => {
    const rows = new Map<string, Record<string, unknown>[]>([['meta', []], ['people', []]]);
    const table = (name: string) => (name.includes('meta') ? rows.get('meta')! : rows.get('people')!);
    const match = (row: Record<string, unknown>, where: Record<string, unknown>) => Object.entries(where).every(([k, v]) => row[k] === v);
    const db = {
      withPlatformAdmin: (run: () => unknown) => run(),
      findOne: async (name: string, where: Record<string, unknown>) => (name.includes('users') ? { firstName: 'A' } : table(name).find((row) => match(row, where)) ?? null),
      insert: async (name: string, data: Record<string, unknown>) => { table(name).push({ id: 1, ...data }); },
      update: async (name: string, where: Record<string, unknown>, data: Record<string, unknown>) => { Object.assign(table(name).find((row) => match(row, where))!, data); },
      delete: async (name: string, where: Record<string, unknown>) => { const list = table(name); list.splice(list.findIndex((row) => match(row, where)), 1); },
    } as never;
    const signup = new SignupProfile(db, async () => 'optional');
    await signup.refusal({ phone: '+359881234567' });
    await signup.remember(7);
    expect(rows.get('people')).toHaveLength(0);
    await SignupProfile.apply(db, 7, 'a@b.test');
    expect(rows.get('people')![0]).toMatchObject({ userId: 7, phone: '+359881234567' });
    expect(rows.get('meta')).toHaveLength(0);
  });

  it('writes to the site that was signed up on, wherever the link is opened', async () => {
    const seen: string[] = [];
    const rows = [{ key: 'signup_profile_pending:7', value: JSON.stringify({ siteId: 'site-a', record: { phone: '+359881234567' } }) }];
    const db = {
      withPlatformAdmin: (run: () => unknown) => run(),
      withTenant: async (id: string) => { seen.push(id); },
      findOne: async () => rows[0],
      delete: async () => true,
    } as never;
    await SignupProfile.apply(db, 7, 'a@b.test');
    expect(seen).toEqual(['site-a']);
  });

  it('accepts real values and empty optional ones', async () => {
    expect(await profile('optional', 'optional').refusal({})).toBeNull();
    expect(await profile('required', 'required').refusal({ phone: '+359 88 123 4567', birthDate: '1991-04-12' })).toBeNull();
  });
});
