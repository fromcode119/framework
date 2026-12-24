import { afterEach, describe, expect, it } from 'vitest';
import { PlatformWorkTracker } from '@/lib/platform-work/platform-work-tracker';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';

const KEY = 'fc_platform_work:job';
const begin = () => PlatformWorkTracker.begin({ id: 'job', kind: PlatformWorkKind.PLATFORM });

describe('closing the card of running work', () => {
  afterEach(() => PlatformWorkTracker.finish('job'));

  it('keeps following the work, and stays closed through its next reports', () => {
    begin();
    PlatformWorkTracker.close('job');
    PlatformWorkTracker.report('job', { percent: 50 });
    expect(PlatformWorkTracker.running()).toMatchObject([{ id: 'job', percent: 50, closed: true }]);
  });

  it('is not undone by another tab that reports the same work', () => {
    begin();
    const stored = JSON.parse(window.localStorage.getItem(KEY) || '{}');
    window.localStorage.setItem(KEY, JSON.stringify({ ...stored, closed: true }));
    PlatformWorkTracker.report('job', { percent: 60 });
    expect(JSON.parse(window.localStorage.getItem(KEY) || '{}')).toMatchObject({ percent: 60, closed: true });
  });

  it('shows the next piece of work again', () => {
    begin();
    PlatformWorkTracker.close('job');
    PlatformWorkTracker.finish('job');
    expect(begin().closed).toBeUndefined();
  });
});
