import { SystemConstants } from '@core/constants/system.constants';
import { ISiteOpening } from '@core/tenant/interfaces/site-opening.interface';
import { ISiteOpeningStage } from '@core/tenant/interfaces/site-opening-stage.interface';
import { IThemeManifest } from '@core/theme/interfaces/theme-manifest.interface';
import { CoercionUtils } from '@core/utils/coercion-utils';

/**
 * How far a site that is not open yet has come: the step the operator picked among those its theme names
 * (`theme.json` `holdingPage.stages`), the operator's line, and the day it is promised for. Its closed page,
 * its record and its own console all say the same thing, because all three read it here.
 */
export class SiteOpening {
  static readonly OPEN: ISiteOpening = { open: true, closed: false, closedAt: '', archivedAt: '', message: '', readyAt: '', stages: [] };

  /** Read inside the site's own scope. */
  static async read(meta: (key: string) => Promise<unknown>, theme: IThemeManifest | null, variables: Record<string, unknown>): Promise<ISiteOpening> {
    const [message, stage, readyAt] = await Promise.all([SystemConstants.META_KEY.HOLDING_MESSAGE, SystemConstants.META_KEY.HOLDING_STAGE, SystemConstants.META_KEY.HOLDING_READY_AT].map(async (key) => CoercionUtils.toString(await meta(key)).trim()));
    const sale = CoercionUtils.toObject(CoercionUtils.toParsedObject(await meta(SystemConstants.META_KEY.WORKSPACE_SALE)));
    return { open: false, closed: Boolean(sale.closedFrom), closedAt: SiteOpening.moment(sale.closedAt), archivedAt: SiteOpening.moment(sale.archivedAt), message, readyAt: SiteOpening.moment(readyAt), stages: SiteOpening.stages(theme, variables, stage) };
  }

  /** The theme's steps that have words. A saved step the theme no longer names gives way to the one it starts at. */
  static stages(theme: IThemeManifest | null, variables: Record<string, unknown>, saved: string): ISiteOpeningStage[] {
    const words = (key?: string) => (key ? CoercionUtils.toString(variables[key]).trim() : '');
    const named = (theme?.holdingPage?.stages ?? []).map((entry) => ({ value: entry.label, label: words(entry.label), note: words(entry.note) })).filter((entry) => entry.label);
    const now = [saved, theme?.holdingPage?.initialStage].find((value) => named.some((entry) => entry.value === value)) ?? '';
    const at = named.findIndex((entry) => entry.value === now);
    return named.map((entry, index) => ({ ...entry, done: index < at, current: index === at }));
  }

  /** The moment as an ISO string; '' for anything that is not one. */
  static moment(value: unknown): string {
    const time = Date.parse(CoercionUtils.toString(value).trim());
    return Number.isNaN(time) ? '' : new Date(time).toISOString();
  }
}
