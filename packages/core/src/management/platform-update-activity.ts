import semver from 'semver';
import { UpdaterState } from '@core/management/enums/updater-state.enum';
import { IPlatformUpdateActivityInput } from '@core/management/interfaces/platform-update-activity-input.interface';

/**
 * Whether a platform update is asked for or being installed, from what is stored about it.
 *
 * Plugin installs wait while it is, so every case in which NOTHING will happen must answer no: an absent
 * updater, one the deployment turned off, a version held until the operator acts, a request for a version
 * this installation has already passed. A yes there would keep the plugins waiting for good.
 */
export class PlatformUpdateActivity {
  /** An updater that has not reported for this long is not running. */
  static readonly SILENT_AFTER_MS = 5 * 60 * 1000;
  /** The step an updater reports when the deployment's own configuration turned it off. */
  static readonly OFF_STEP = 'turnedOffByDeployment';

  static isUpdating(input: IPlatformUpdateActivityInput): boolean {
    const { status } = input;
    if (!PlatformUpdateActivity.isReporting(status, input.now) || status?.step === PlatformUpdateActivity.OFF_STEP) return false;
    if (status?.state === UpdaterState.UPDATING.value) return true;
    const requested = PlatformUpdateActivity.bare(input.requested);
    const installed = PlatformUpdateActivity.bare(input.installed);
    if (!semver.valid(requested) || !semver.valid(installed) || !semver.gt(requested, installed)) return false;
    const held = status?.state === UpdaterState.HELD.value && PlatformUpdateActivity.bare(status?.to) === requested;
    return !held || PlatformUpdateActivity.bare(input.restartAllowed) === requested;
  }

  static isReporting(status: Record<string, unknown> | null, now = Date.now()): boolean {
    const at = Date.parse(String(status?.reportedAt ?? ''));
    return Number.isFinite(at) && now - at < PlatformUpdateActivity.SILENT_AFTER_MS;
  }

  private static bare(version: unknown): string {
    return String(version ?? '').trim().replace(/^v/, '');
  }
}
