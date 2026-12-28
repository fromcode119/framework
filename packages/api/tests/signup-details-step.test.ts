import { describe, expect, it } from 'vitest';
import { SignupDetailsStep } from '@api/controllers/auth/signup-details-step';

/** After a provider sign-in: who is asked for the phone and birth date the site's sign-up asks for, and how often. */
describe('SignupDetailsStep', () => {
  const user = { id: 7, email: 'ana@example.test' };
  const ASKING = '/your-details?next=%2Fcheckout%3Fa%3D1';

  const step = (phone: string, birthDate: string, person: Record<string, string> | null = null) => {
    const meta = new Map([['signup_phone_field', phone], ['signup_birth_date_field', birthDate]]);
    const db: any = { findOne: async () => person };
    const subject = new SignupDetailsStep(db, async (key) => meta.get(key) ?? null, async (key, value) => meta.set(key, value));
    return (site = 'site-a') => subject.pathFor(user, site, '/checkout?a=1');
  };

  it('asks nothing on a site whose sign-up asks nothing', async () => {
    expect(await step('off', 'off')()).toBe('/checkout?a=1');
  });

  it('asks once per site when the fields are optional, and leads on to where the person was going', async () => {
    const go = step('optional', 'optional');
    expect(await go()).toBe(ASKING);
    expect(await go()).toBe('/checkout?a=1');
    expect(await go('site-b')).toBe(ASKING);
  });

  it('asks at every sign-in while a required field is missing', async () => {
    const go = step('required', 'optional', { birthDate: '1980-04-12' });
    expect(await go()).toBe(ASKING);
    expect(await go()).toBe(ASKING);
  });

  it('never asks somebody whose record has what the site asks for', async () => {
    expect(await step('required', 'optional', { phone: '+359881234567', birthDate: '1980-04-12' })()).toBe('/checkout?a=1');
    expect(await step('optional', 'off', { phone: '+359881234567' })()).toBe('/checkout?a=1');
  });
});
