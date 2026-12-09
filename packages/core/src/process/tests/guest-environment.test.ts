import { describe, expect, it } from 'vitest';
import { GuestEnvironment } from '@core/process/guest-environment';

describe('GuestEnvironment', () => {
  it('passes the allocator setting and the build mode, and nothing else', () => {
    const env = GuestEnvironment.build({ MALLOC_ARENA_MAX: '2', NODE_ENV: 'production', DATABASE_URL: 'postgres://secret', JWT_SECRET: 'x', PATH: '/usr/bin' } as NodeJS.ProcessEnv);
    expect(env).toEqual({ MALLOC_ARENA_MAX: '2', NODE_ENV: 'production' });
  });

  it('is empty when the host has no allocator setting', () => {
    expect(GuestEnvironment.build({ DATABASE_URL: 'postgres://secret' } as NodeJS.ProcessEnv)).toEqual({});
  });

  it('points the guest at its own temp directory when it has one', () => {
    expect(GuestEnvironment.build({} as NodeJS.ProcessEnv, '/run/x/1/guest/tmp')).toEqual({ TMPDIR: '/run/x/1/guest/tmp' });
  });
});
