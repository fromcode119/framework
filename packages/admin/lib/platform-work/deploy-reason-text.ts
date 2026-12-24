import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * How an update replaced the apps and why, in the reader's language. The updater reports the reason as a
 * line of its own log, in English and in terms of services and ports; a person needs to know whether the
 * sites kept working and, when they did not, what stopped it. A reason that is not known here is said as
 * it was reported rather than left out.
 */
export class DeployReasonText {
  private static readonly REASONS: ReadonlyArray<readonly [RegExp, string]> = [
    [/^the deploy mode is set to restart/, 'chosen'],
    [/^this release introduces the edge/, 'edge'],
    [/^this release runs /, 'database'],
    [/^not enough memory/, 'memory'],
  ];

  /** Why the apps could not be replaced one by one. */
  static of(reason: unknown): string {
    const text = String(reason ?? '');
    const known = DeployReasonText.REASONS.find(([pattern]) => pattern.test(text))?.[1];
    return known ? AdminI18n.t(`settings.updates.selfUpdate.reasons.${known}`) : text;
  }

  /** What the last update did to the sites: nothing when it rolled, a short stop and its cause when it did not. */
  static outcome(mode: unknown, reason: unknown): string {
    if (!mode) return '';
    if (mode === 'rolling') return AdminI18n.t('settings.updates.selfUpdate.replacedRolling');
    return AdminI18n.t('settings.updates.selfUpdate.replacedRestart', { reason: DeployReasonText.of(reason) });
  }
}
