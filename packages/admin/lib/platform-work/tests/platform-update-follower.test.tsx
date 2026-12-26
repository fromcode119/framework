import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminApi } from '@/lib/api';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PlatformUpdateFollower } from '@/lib/platform-work/platform-update-follower';
import { PlatformWorkTracker } from '@/lib/platform-work/platform-work-tracker';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';

describe('following a platform update', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(AdminI18n, 't').mockImplementation((key: string) => key);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('stops saying it waits for plugins once they are installed', async () => {
    const asked = { requested: '1.1.0', updaterRunning: true, status: { state: 'idle' } };
    const answers = [
      { ...asked, plan: { reason: 'waitingPlugins', heldBy: '1.1.0' } },
      { ...asked, plan: { reason: 'requested', target: '1.1.0' } },
      { ...asked, status: { state: 'updating', to: '1.1.0', step: '' }, plan: {} },
      { updaterRunning: true, status: { state: 'idle' }, plan: {} },
    ];
    vi.spyOn(AdminApi, 'get').mockImplementation(async () => ({ selfUpdate: answers.length > 1 ? answers.shift() : answers[0] }) as never);
    const report = vi.spyOn(PlatformWorkTracker, 'report');

    const done = PlatformUpdateFollower.follow(PlatformWorkTracker.begin({ id: 'platform', kind: PlatformWorkKind.PLATFORM, message: '' }));
    await vi.runAllTimersAsync();
    await done;

    expect(report.mock.calls.map(([, patch]) => patch.message)).toEqual([
      'settings.updates.selfUpdate.waitingPlugins', 'settings.updates.applyingUpdate', 'settings.updates.selfUpdate.updating',
    ]);
  });
});
