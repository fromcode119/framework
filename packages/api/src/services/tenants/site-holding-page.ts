import { promises as fs } from 'fs';
import path from 'path';
import Handlebars from 'handlebars';
import { ApiPathUtils, CoercionUtils, ISiteOpening, IThemeManifest, Logger, SiteOpening, SystemConstants, TenantRecord, ThemeManager, WorkspaceConsoleAddresses } from '@fromcode119/core';
import { IDatabaseManager } from '@fromcode119/database';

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

  /** What one site shows, from its saved line, step and day and the steps its theme names. */
  static read(db: IDatabaseManager, siteId: string, theme: IThemeManifest | null, variables: Record<string, unknown>): Promise<ISiteOpening> {
    return db.withTenant(siteId, () => SiteOpening.read((key) => SiteHoldingPage.meta(db, key), theme, variables));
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
      const engine = Handlebars.create();
      engine.registerHelper('asset', (value: unknown) => SiteHoldingPage.asset(theme.slug, CoercionUtils.toString(value)));
      return engine.compile(template)({
        site: { host: site.address, name: await SiteHoldingPage.meta(db, SystemConstants.META_KEY.SITE_NAME) },
        theme: variables, version: theme.version, message: page.message, closed: page.closed || site.isArchived, archived: site.isArchived, accountUrl: await WorkspaceConsoleAddresses.urlFor(db, site.id), ready: await SiteHoldingPage.promisedDay(db, themes, page.readyAt), stages: page.stages, current: page.stages.find((entry) => entry.current) ?? null,
      });
    } catch (error: unknown) {
      SiteHoldingPage.logger.error(`Theme "${theme.slug}" could not draw the holding page of site "${site.id}"`, error);
      return '';
    }
  }

  /** The promised day, written as the theme's setting says or in the site's language, in its time zone; '' when none was promised or it has passed. */
  static async promisedDay(db: IDatabaseManager, themes: ThemeManager | null, readyAt: string): Promise<string> {
    if (!readyAt || Date.parse(readyAt) < Date.now()) return '';
    const setting = themes?.getActiveThemeManifest()?.holdingPage?.dateLocale;
    const written = setting ? CoercionUtils.toString((await themes!.getActiveThemeVariables())[setting]).trim() : '';
    const [locale, timeZone] = [written || await SiteHoldingPage.meta(db, SystemConstants.META_KEY.DEFAULT_LOCALE), await SiteHoldingPage.meta(db, SystemConstants.META_KEY.TIMEZONE)];
    return new Intl.DateTimeFormat(locale || undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: timeZone || undefined }).format(new Date(readyAt));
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
