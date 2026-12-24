import { describe, it, expect } from 'vitest';
import { SignupProfile } from '@api/controllers/auth/signup-profile';

const profile = (phone: string | null, birth: string | null) =>
  new SignupProfile(null, async (key) => (key === 'signup_phone_field' ? phone : birth), () => new Date('2026-12-24T12:00:00Z'));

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

  it('accepts real values and empty optional ones', async () => {
    expect(await profile('optional', 'optional').refusal({})).toBeNull();
    expect(await profile('required', 'required').refusal({ phone: '+359 88 123 4567', birthDate: '1991-04-12' })).toBeNull();
  });
});
