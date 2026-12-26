import { describe, expect, it } from 'vitest';
import { PlatformUpdateActivity } from '@core/management/platform-update-activity';

const now = Date.parse('2026-01-01T12:00:00Z');
const reported = (patch: Record<string, unknown> = {}, minutesAgo = 1) => ({ state: 'idle', step: '', to: '', reportedAt: new Date(now - minutesAgo * 60_000).toISOString(), ...patch });
const ask = (status: Record<string, unknown> | null, requested = '', restartAllowed = '') =>
  PlatformUpdateActivity.isUpdating({ status, requested, restartAllowed, installed: '1.0.0', now });

describe('whether the platform is being updated', () => {
  it('is while the updater installs a version, asked for or not', () => {
    expect(ask(reported({ state: 'updating', to: '1.1.0' }))).toBe(true);
    expect(ask(reported(), 'v1.1.0')).toBe(true);
    expect(ask(reported())).toBe(false);
  });

  it('is not when nothing will install the requested version, so plugins never wait for good', () => {
    expect(ask(null, '1.1.0')).toBe(false);
    expect(ask(reported({}, 6), '1.1.0')).toBe(false);
    expect(ask(reported({ state: 'updating', to: '1.1.0' }, 6))).toBe(false);
    expect(ask(reported({ step: PlatformUpdateActivity.OFF_STEP }), '1.1.0')).toBe(false);
    expect(ask(reported(), '0.9.0')).toBe(false);
    expect(ask(reported(), '1.0.0')).toBe(false);
  });

  it('is not while a version is held, until the restart is allowed or a newer one is asked for', () => {
    const held = reported({ state: 'held', to: '1.1.0' });
    expect(ask(held, '1.1.0')).toBe(false);
    expect(ask(held, '1.1.0', '1.1.0')).toBe(true);
    expect(ask(held, '1.2.0')).toBe(true);
  });
});
