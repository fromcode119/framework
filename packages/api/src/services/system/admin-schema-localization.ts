import { AdminPersonalDataLocalizer, AdminSchemaLocalizer } from '@fromcode119/core';
import { PluginManager } from '@fromcode119/core';
import { AdminConsoleLocale } from '@api/services/system/admin-console-locale';

/**
 * Binds `AdminSchemaLocalizer` to the console's language for the person making the request
 * ({@link AdminConsoleLocale}) and to the plugins' dictionaries the api already holds.
 * No language resolved means no translation: the schemas go out as declared.
 */
export class AdminSchemaLocalization {
  /** For an authenticated admin request: the person's own language, else the site's default. */
  static async forRequest(manager: PluginManager, req?: object): Promise<AdminSchemaLocalizer> {
    return AdminSchemaLocalization.forLocale(manager, await AdminConsoleLocale.resolve(manager, req));
  }

  /**
   * For a payload shared between callers (edge-cached): the site's default only, never one person's
   * choice, or the next visitor would be served someone else's language.
   */
  static async forSite(manager: PluginManager): Promise<AdminSchemaLocalizer> {
    return AdminSchemaLocalization.forLocale(manager, await AdminConsoleLocale.siteDefault(manager));
  }

  /** The personal data plugins declare, worded for the person making the request. */
  static async personalData(manager: PluginManager, req?: object): Promise<AdminPersonalDataLocalizer> {
    return new AdminPersonalDataLocalizer(
      AdminSchemaLocalization.lookup(manager, await AdminConsoleLocale.resolve(manager, req)),
      (pluginSlug) => String(manager.plugins.get(pluginSlug)?.manifest?.name ?? ''),
    );
  }

  /**
   * Roles plugins declare, worded for the person making the request from `admin.roles.<slug>.label |
   * description`. A role somebody renamed no longer reads as its plugin declared it, and keeps its name.
   */
  static async roles<T extends { slug: string; name: string; description?: string | null; pluginSlug?: string | null }>(manager: PluginManager, roles: T[], req?: object): Promise<T[]> {
    const locale = await AdminConsoleLocale.resolve(manager, req);
    const words = AdminSchemaLocalization.lookup(manager, locale);
    const declared = AdminSchemaLocalization.lookup(manager, 'en');
    const word = (role: T, stored: string, part: string): string => {
      const key = `admin.roles.${role.slug}.${part}`;
      return stored && role.pluginSlug && declared(role.pluginSlug, key) === stored ? words(role.pluginSlug, key) || stored : stored;
    };
    return roles.map((role) => ({ ...role, name: word(role, role.name, 'label'), description: word(role, String(role.description ?? ''), 'description') }));
  }

  /**
   * People with the name of the plugin they came in through (`sourceLabel`). Named here and not from the
   * console's menu: a plugin the open site does not run has no menu entry, and its bare slug was shown.
   */
  static async peopleSources<T extends { source?: string | null }>(manager: PluginManager, people: T[], req?: object): Promise<Array<T & { sourceLabel?: string }>> {
    const words = AdminSchemaLocalization.lookup(manager, await AdminConsoleLocale.resolve(manager, req));
    return people.map((person) => {
      const manifest = manager.plugins.get(String(person.source ?? ''))?.manifest;
      return manifest ? { ...person, sourceLabel: words(manifest.slug, 'admin.label') || manifest.name } : person;
    });
  }

  static forLocale(manager: PluginManager, locale: string): AdminSchemaLocalizer {
    return new AdminSchemaLocalizer(
      AdminSchemaLocalization.lookup(manager, locale),
      // Key names have no literal in the schema to fall back on, so with no language they are read in English.
      (pluginSlug, key) => manager.i18n.entries(`${pluginSlug}.${key}`, AdminSchemaLocalization.target(locale) || 'en'),
      (pluginSlug, english) => (AdminSchemaLocalization.target(locale) ? manager.i18n.settingText(pluginSlug, english, AdminSchemaLocalization.target(locale)) : ''),
    );
  }

  private static lookup(manager: PluginManager, locale: string): (pluginSlug: string, key: string) => string {
    const target = AdminSchemaLocalization.target(locale);
    return (pluginSlug, key) => (target ? manager.i18n.translateOrFallback(`${pluginSlug}.${key}`, '', {}, target) : '');
  }

  private static target(locale: string): string {
    return String(locale || '').trim().toLowerCase();
  }
}
