import { promises as fs } from 'fs';
import path from 'path';
import Handlebars from 'handlebars';
import { ApiPathUtils, CoercionUtils, IThemeManifest, Logger, SystemConstants, TenantRecord, ThemeManager } from '@fromcode119/core';
import { IDatabaseManager } from '@fromcode119/database';
import { ISiteHoldingStage } from '@api/services/tenants/interfaces/site-holding-stage.interface';

/**
 * The page a site that is not open yet answers with, drawn by the site's own theme.
 *
 * The theme ships `src/overrides/framework/pages/<language>/holding-page.html`, beside its email overrides,
 * and names in `theme.json` (`holdingPage.stages`) which of its settings are the steps of the work. The
 * operator picks the step and writes the line in the site's record. A theme that ships no page leaves the
 * framework's own plain one.
 */
export class SiteHoldingPage {
  private static readonly logger = new Logger({ namespace: 'site-holding-page' });
  private static readonly DIRECTORY = path.join('src', 'overrides', 'framework', 'pages');
  private static readonly FILE = 'holding-page.html';
  private static readonly BASE_LOCALE = 'en';

  private constructor(readonly message: string, readonly stage: string, readonly stages: ISiteHoldingStage[]) {}

  /** What one site shows, from its saved line and step and the steps its theme names. */
  static async read(db: IDatabaseManager, siteId: string, theme: IThemeManifest | null, variables: Record<string, unknown>): Promise<SiteHoldingPage> {
    const [message, saved] = await db.withTenant(siteId, async () => [
      await SiteHoldingPage.meta(db, SystemConstants.META_KEY.HOLDING_MESSAGE),
      await SiteHoldingPage.meta(db, SystemConstants.META_KEY.HOLDING_STAGE),
    ]);
    const stages = (theme?.holdingPage?.stages ?? [])
      .map((entry) => ({ value: entry.label, label: CoercionUtils.toString(variables[entry.label]).trim(), note: entry.note ? CoercionUtils.toString(variables[entry.note]).trim() : '' }))
      .filter((entry) => entry.label);
    // A step the theme no longer names is not shown; the step it declares as its first is.
    const stage = [saved, theme?.holdingPage?.initialStage].find((value) => stages.some((entry) => entry.value === value)) ?? '';
    return new SiteHoldingPage(message, stage, stages);
  }

  /** The active theme's page for the site bound to this request; '' when its theme ships none. */
  static async html(db: IDatabaseManager, themes: ThemeManager, site: TenantRecord): Promise<string> {
    const theme = themes.getActiveThemeManifest();
    if (!theme) return '';
    try {
      const template = await SiteHoldingPage.template(themes.getThemeDirectory(theme.slug), await SiteHoldingPage.meta(db, SystemConstants.META_KEY.DEFAULT_LOCALE));
      if (!template) return '';
      const variables = await themes.getActiveThemeVariables();
      const page = await SiteHoldingPage.read(db, site.id, theme, variables);
      const at = page.stages.findIndex((entry) => entry.value === page.stage);
      const stages = page.stages.map((entry, index) => ({ ...entry, done: index < at, current: index === at }));
      const engine = Handlebars.create();
      engine.registerHelper('asset', (value: unknown) => SiteHoldingPage.asset(theme.slug, CoercionUtils.toString(value)));
      return engine.compile(template)({
        site: { host: site.primaryHost, name: await SiteHoldingPage.meta(db, SystemConstants.META_KEY.SITE_NAME) },
        theme: variables, version: theme.version, message: page.message, stages, current: stages[at] ?? null,
      });
    } catch (error: unknown) {
      SiteHoldingPage.logger.error(`Theme "${theme.slug}" could not draw the holding page of site "${site.id}"`, error);
      return '';
    }
  }

  /** A theme file by its path in the theme; an address that is already one stays as it is. */
  private static asset(slug: string, value: string): string {
    if (!value || value.startsWith('/') || /^https?:\/\//i.test(value)) return value;
    return ApiPathUtils.themeUiAssetPath(slug, value);
  }

  private static async template(themeDirectory: string, locale: string): Promise<string> {
    const language = locale.toLowerCase().split('-')[0].replace(/[^a-z]/g, '');
    for (const folder of new Set([language, SiteHoldingPage.BASE_LOCALE])) {
      if (!folder) continue;
      const found = await fs.readFile(path.join(themeDirectory, SiteHoldingPage.DIRECTORY, folder, SiteHoldingPage.FILE), 'utf-8').catch(() => '');
      if (found) return found;
    }
    return '';
  }

  private static async meta(db: IDatabaseManager, key: string): Promise<string> {
    return CoercionUtils.toString((await db.findOne(SystemConstants.TABLE.META, { key }))?.value).trim();
  }
}
