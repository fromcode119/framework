import { CoercionUtils } from '@fromcode119/core';
import { ISiteLabel } from '@/lib/tenants/interfaces/site-label.interface';

/** What the server asks when it stops before turning this installation into its first site. */
export class SiteLabelsQuestion {
  static readonly RENAME = 'rename';
  static readonly KEEP = 'keep';

  private constructor(readonly siteId: string, readonly found: ISiteLabel[]) {}

  /** The question a refused request carries, or null when it was refused for another reason. */
  static fromError(error: { data?: { siteLabels?: { siteId?: unknown; found?: unknown } } } | null | undefined): SiteLabelsQuestion | null {
    const asked = error?.data?.siteLabels;
    if (!Array.isArray(asked?.found) || !asked.found.length) return null;
    return new SiteLabelsQuestion(CoercionUtils.toString(asked.siteId), asked.found.map((label: Record<string, unknown>) => ({
      plugin: CoercionUtils.toString(label.plugin),
      table: CoercionUtils.toString(label.table),
      column: CoercionUtils.toString(label.column),
      value: CoercionUtils.toString(label.value),
      rows: CoercionUtils.toNumber(label.rows),
    })));
  }
}
