import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/i18n/admin-i18n', () => ({
  AdminI18n: { locale: 'en-GB', t: (key: string, vars?: Record<string, unknown>) => (vars ? `${key} ${JSON.stringify(vars)}` : key) },
}));

import { PlatformUpdateView } from '@/app/settings/updates/platform-update-view';
import { ReleaseNotesPoints } from '@/app/settings/updates/release-notes-points';
import { StatusTone } from '@/components/ui/enums/status-tone.enum';

const status = (over: Record<string, unknown> = {}) => ({ state: 'idle', to: '', step: '', error: '', finishedAt: '', deployMode: '', deployReason: '', ...over });

/** An image installation at 1.0.0; `reason` is the plan's, `over` the updater's report. */
const image = (latest: string, reason: string, over: Record<string, unknown> = {}, self: Record<string, unknown> = {}) => new PlatformUpdateView({
  latest, hasUpdate: latest !== '1.0.0',
  selfUpdate: { plan: { current: '1.0.0', reason, heldBy: reason.startsWith('held') || reason === 'waitingPlugins' ? latest : '' }, requested: '', updaterRunning: true, status: status(over), ...self },
}, null, '1.0.0');

describe('PlatformUpdateView', () => {
  it('a check that failed or named no version is not known, never up to date', () => {
    for (const view of [new PlatformUpdateView(null, 'no answer', '1.0.0'), new PlatformUpdateView({ latest: '' }, null, '1.0.0'), image('1.0.0', 'unknown')]) {
      expect(view.tone).toBe(StatusTone.WARNING);
      expect(view.title).toContain('status.unknown');
      expect(view.canInstall).toBe(false);
    }
  });

  it('up to date, with how it was updated only when that report is about this version', () => {
    const at = '2027-01-01T09:55:00.000Z';
    expect(image('1.0.0', 'current', { state: 'succeeded', to: 'v1.0.0', finishedAt: at, deployMode: 'rolling' }).text).toContain('updatedRolling');
    expect(image('1.0.0', 'current', { state: 'succeeded', to: '0.9.0', finishedAt: at, deployMode: 'rolling' }).text).not.toContain('updated');
    expect(image('1.0.0', 'current').tone).toBe(StatusTone.SUCCESS);
  });

  it('what a successful update left undone is still said', () => {
    expect(image('1.0.0', 'current', { state: 'succeeded', to: '1.0.0', finishedAt: '2027-01-01T09:55:00.000Z', deployMode: 'rolling', error: 'left one' }).text).toContain('left one');
  });

  it('a new version can be installed, unless nothing would act on the button', () => {
    expect(image('1.1.0', 'off').canInstall).toBe(true);
    expect(image('1.1.0', 'heldBreaking').canInstall).toBe(true);
    expect(image('1.1.0', 'off', { step: 'turnedOffByDeployment' }).canInstall).toBe(false);
    const gone = image('1.1.0', 'off', {}, { updaterRunning: false });
    expect([gone.canInstall, gone.tone]).toEqual([false, StatusTone.DANGER]);
    expect(new PlatformUpdateView({ latest: '1.1.0', hasUpdate: true, canApplyInPlace: false }, null, '1.0.0').canInstall).toBe(false);
  });

  it('a running update says where it is, and that the sites work only when it is known', () => {
    const steps = (step: string) => image('1.1.0', 'requested', { state: 'updating', to: '1.1.0', step }).steps.map((entry) => (entry.state as { value: string }).value);
    expect(steps('Downloading images')).toEqual(['now', 'next', 'next', 'next']);
    expect(image('1.1.0', 'requested', { state: 'updating', to: '1.1.0' }).text).not.toContain('sites');
    expect(image('1.1.0', 'requested', { state: 'updating', to: '1.1.0', deployMode: 'rolling' }).text).toContain('sitesWork');
    expect(image('1.1.0', 'requested', { state: 'updating', to: '1.1.0', deployMode: 'restart' }).text).toContain('sitesStop');
    expect(image('1.1.0', 'requested', {}, { requested: '1.1.0' })).toMatchObject({ running: true, canInstall: false, steps: [] });
  });

  it('waits for a restart, and tells a failure unless that version was passed', () => {
    expect(image('1.1.0', 'heldRolling', { state: 'failed', to: '1.1.0' })).toMatchObject({ heldRolling: true, canInstall: false });
    const failed = image('1.1.0', 'heldFailed', { state: 'rolledBack', to: '1.1.0', error: 'no answer' });
    expect([failed.tone, failed.canInstall]).toEqual([StatusTone.DANGER, true]);
    expect(failed.title).toContain('notInstalled');
    expect(image('1.0.0', 'current', { state: 'failed', to: '0.9.0', error: 'old' }).tone).toBe(StatusTone.SUCCESS);
  });
});

describe('ReleaseNotesPoints', () => {
  it('joins the lines of one point and leaves the group headings out', () => {
    expect(ReleaseNotesPoints.of('### Changed\n- One that\n  goes on\n- Two\n\nA paragraph')).toEqual(['One that goes on', 'Two', 'A paragraph']);
    expect(ReleaseNotesPoints.of('')).toEqual([]);
  });
});
