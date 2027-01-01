import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Where a running update is, in the reader's language. The updater reports each step as a line of its own
 * log, in English and naming the services it touches; a person waiting needs only which part it is at.
 */
export class UpdateStepText {
  /** The first match wins; any other step belongs to replacing the apps. */
  private static readonly PARTS: ReadonlyArray<readonly [RegExp, string]> = [
    [/^(Downloading|$)/, 'download'],
    [/previous version back/, 'undo'],
    [/^Waiting for/, 'check'],
    [/^(Removing|Rolling the gateway|Recreating|Leaving|Could not bring)/, 'finish'],
  ];

  /** Which part a step belongs to: `download`, `replace`, `check`, `finish` or `undo`. */
  static part(step: unknown): string {
    return UpdateStepText.PARTS.find(([pattern]) => pattern.test(String(step ?? '')))?.[1] ?? 'replace';
  }

  static of(step: unknown): string {
    return AdminI18n.t(`settings.updates.selfUpdate.steps.${UpdateStepText.part(step)}`);
  }
}
