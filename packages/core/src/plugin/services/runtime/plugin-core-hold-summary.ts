import semver from 'semver';
import { IPluginCoreHoldSummary } from '@core/plugin/interfaces/plugin-core-hold-summary.interface';

/**
 * Turns the list of updates a batch held back for the core into the one thing the operator has to do:
 * update the core to at least X. Eight copies of "needs core >=0.2.721, update the core first" said the
 * same sentence eight times and buried the single action under it.
 */
export class PluginCoreHoldSummary {
  static from(held: { slug: string; required: string }[], running: string): IPluginCoreHoldSummary | null {
    if (!held.length) return null;
    let required = '';
    for (const entry of held) {
      const minimum = semver.validRange(entry.required) ? semver.minVersion(entry.required)?.version ?? '' : '';
      if (minimum && (!required || semver.gt(minimum, required))) required = minimum;
    }
    // A range we cannot read is still named as written, so the notice never states a version nobody declared.
    if (!required) required = held[0].required;
    return { slugs: held.map((entry) => entry.slug), required, running };
  }
}
