import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminApi } from '@/lib/api';
import { PlatformWorkTracker } from '@/lib/platform-work/platform-work-tracker';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';
import { PlatformWorkResumer } from '@/lib/platform-work/platform-work-resumer';
import { PluginUpdateAll } from '@/lib/platform-work/plugin-update-all';
import { NotificationType } from '@/components/enums/notification-type.enum';

const KEY = 'fc_platform_work:batch';
const operation = (patch: Record<string, unknown>) => ({ operation: { id: 'batch', status: 'running', phase: 'updating-plugin', message: 'working', ...patch } });

/** Answers as the api does: the operation's steps in order, then the installed list. */
const answer = (steps: any[], installed: Record<string, string>) => vi.spyOn(AdminApi, 'get').mockImplementation(async (path: string) => {
  if (!path.includes('operations')) return Object.entries(installed).map(([slug, version]) => ({ manifest: { slug, version } }));
  const step = steps.length > 1 ? steps.shift() : steps[0];
  if (step instanceof Error) throw step;
  return step;
});

const begin = () => PlatformWorkTracker.begin({ id: 'batch', kind: PlatformWorkKind.UPDATE_ALL, targets: { 'sample-a': '1.1.0', 'sample-b': '2.0.0' } });

describe('updating every plugin', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    PlatformWorkTracker.finish('batch');
    window.localStorage.clear();
    PlatformWorkTracker.ended().forEach((notice) => PlatformWorkTracker.dismiss(notice));
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('is kept for the next document until it ends', async () => {
    answer([operation({}), operation({ status: 'completed', phase: 'completed', updatedSlugs: ['sample-a', 'sample-b'] })], { 'sample-a': '1.1.0', 'sample-b': '2.0.0' });
    const done = PluginUpdateAll.follow(begin());
    expect(JSON.parse(window.localStorage.getItem(KEY) || '{}')).toMatchObject({ kind: 'update-all', targets: { 'sample-a': '1.1.0' } });
    await vi.runAllTimersAsync();
    await done;
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(PlatformWorkTracker.ended().map((notice) => notice.type)).toEqual([NotificationType.SUCCESS]);
  });

  it('asks as the platform, so a site page can follow it too', async () => {
    const get = answer([operation({ status: 'completed', phase: 'completed', updatedSlugs: [] })], {});
    const done = PluginUpdateAll.follow(begin());
    await vi.runAllTimersAsync();
    await done;
    get.mock.calls.forEach(([, options]) => expect((options as any).headers).toEqual({ 'X-Framework-Scope': '@platform' }));
  });

  it('outlives questions that go unanswered', async () => {
    answer([new TypeError('Failed to fetch'), new TypeError('Failed to fetch'), operation({ status: 'completed', phase: 'completed', updatedSlugs: ['sample-a'] })], { 'sample-a': '1.1.0' });
    const done = PluginUpdateAll.follow(begin());
    await vi.runAllTimersAsync();
    await done;
    expect(PlatformWorkTracker.ended().map((notice) => notice.type)).toEqual([NotificationType.SUCCESS]);
  });

  it('waits as long as the platform update takes, then is followed to its end', async () => {
    const waiting = operation({ phase: 'waiting-for-platform', messageKey: 'waitingForPlatform' });
    const unanswered = Array.from({ length: 200 }, () => new TypeError('Failed to fetch'));
    const long = Array.from({ length: 1000 }, () => waiting);
    answer([...long, ...unanswered, operation({ status: 'completed', phase: 'completed', updatedSlugs: ['sample-a'] })], { 'sample-a': '1.1.0' });
    const done = PluginUpdateAll.follow(begin());
    await vi.runAllTimersAsync();
    await done;
    expect(PlatformWorkTracker.ended().map((notice) => notice.type)).toEqual([NotificationType.SUCCESS]);
  });

  it('is told by the installed versions when the api restarted and forgot the operation', async () => {
    answer([Object.assign(new Error('not found'), { status: 404 })], { 'sample-a': '1.1.0', 'sample-b': '2.0.0' });
    const done = PluginUpdateAll.follow(begin());
    await vi.runAllTimersAsync();
    await done;
    expect(PlatformWorkTracker.ended().map((notice) => notice.type)).toEqual([NotificationType.SUCCESS]);
  });

  it('is followed when the platform started it by itself, once, however often it is found', async () => {
    const steps = [operation({}), operation({ status: 'completed', phase: 'completed', updatedSlugs: ['sample-a'] })];
    vi.spyOn(AdminApi, 'get').mockImplementation(async (path: string) => {
      if (path.includes('running-work')) return { platform: false, plugins: { id: 'batch', targets: { 'sample-a': '1.1.0' } } };
      if (!path.includes('operations')) return [{ manifest: { slug: 'sample-a', version: '1.1.0' } }];
      return steps.length > 1 ? steps.shift() : steps[0];
    });
    await PlatformWorkResumer.detect();
    await PlatformWorkResumer.detect();
    expect(PlatformWorkTracker.running()).toMatchObject([{ id: 'batch', targets: { 'sample-a': '1.1.0' } }]);
    await vi.runAllTimersAsync();
    expect(PlatformWorkTracker.ended().map((notice) => notice.type)).toEqual([NotificationType.SUCCESS]);
  });

  it('says once what was installed while nobody looked, and not what it already followed', async () => {
    let at = '2026-01-01T10:00:00.000Z';
    vi.spyOn(AdminApi, 'get').mockImplementation(async (path: string) => {
      if (path.includes('running-work')) return { platform: false, plugins: null, ended: { platform: null, plugins: { at, slugs: ['sample-a'] } } };
      if (!path.includes('operations')) return [];
      return operation({ status: 'completed', phase: 'completed', updatedSlugs: [], updatedAt: '2026-01-01T12:00:30.000Z' });
    });
    await PlatformWorkResumer.detect();
    expect(PlatformWorkTracker.ended()).toEqual([]);
    at = '2026-01-01T11:00:00.000Z';
    await PlatformWorkResumer.detect();
    await PlatformWorkResumer.detect();
    expect(PlatformWorkTracker.ended()).toHaveLength(1);
    expect(PlatformWorkTracker.ended()[0].message).toContain('sample-a');

    const done = PluginUpdateAll.follow(begin());
    await vi.runAllTimersAsync();
    await done;
    at = '2026-01-01T12:00:00.000Z';
    await PlatformWorkResumer.detect();
    expect(PlatformWorkTracker.ended()).toHaveLength(2);
  });

  it('reports a failed batch as failed, whatever words the failure uses', async () => {
    answer([operation({ status: 'failed', error: 'Failed to fetch the package' })], {});
    const done = PluginUpdateAll.follow(begin());
    await vi.runAllTimersAsync();
    await done;
    expect(PlatformWorkTracker.ended()).toMatchObject([{ message: 'Failed to fetch the package' }]);
  });
});
