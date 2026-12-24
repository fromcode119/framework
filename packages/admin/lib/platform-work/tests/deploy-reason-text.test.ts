import { DeployReasonText } from '@/lib/platform-work/deploy-reason-text';

describe('DeployReasonText', () => {
  it('leaves the figures of a rolling update out', () => {
    const line = DeployReasonText.outcome('rolling', 'rolling needs about 0.7 GB spare while api is swapped; 4.0 GB is available');
    expect(line).not.toBe('');
    expect(line).not.toMatch(/GB|api/);
  });

  it('knows every reason the updater restarts for', () => {
    const reported = [
      'the deploy mode is set to restart',
      'this release introduces the edge, which takes ports 80 and 443 from the gateway',
      'this release runs migration 90 (new core migrations need the old api stopped first)',
      'not enough memory: rolling needs about 0.7 GB spare while api is swapped',
    ];
    reported.forEach((reason) => expect(DeployReasonText.of(reason)).not.toBe(reason));
  });

  it('says an unknown reason as it was reported, and nothing when there was no update', () => {
    expect(DeployReasonText.of('the disk is full')).toBe('the disk is full');
    expect(DeployReasonText.outcome('', '')).toBe('');
  });
});
