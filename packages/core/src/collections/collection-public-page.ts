import { ICollection } from '@core/collections/interfaces/collection.interface';

/**
 * Whether a collection's records have a PUBLIC PAGE, and under which prefix.
 *
 * A `slug` field is NOT that proof, and used to be treated as it: every collection with a slug —
 * staff, tax classes, shipping zones, marketplace listings — got a "Preview & Permalink" card
 * advertising `<site>/<slug>`, a URL built from a hardcoded `/:slug` fallback that nothing serves.
 *
 * So the public page must be DECLARED: either `admin.previewPrefixSettingsKey` (the setting that holds
 * the route's prefix — what every collection with a real detail page already sets) or an explicit
 * `admin.preview: true` for one that serves at the site root with no prefix setting.
 * `admin.preview: false` still wins outright, so the existing opt-outs keep working.
 */
export class CollectionPublicPage {
  static isServed(collection?: ICollection | null): boolean {
    const admin = collection?.admin as any;
    if (!collection || admin?.preview === false) return false;
    const hasSlug = Array.isArray(collection.fields) && collection.fields.some((field) => field?.name === 'slug');
    return hasSlug && (admin?.preview === true || Boolean(admin?.previewPrefixSettingsKey));
  }

  /** The path segment the owning plugin's settings put before the record's own address. */
  static prefixOf(collection: ICollection, pluginSettings?: Record<string, any>): string {
    const key = collection.admin?.previewPrefixSettingsKey;
    if (!key || !pluginSettings?.[key]) return '';
    return String(pluginSettings[key]).replace(/^\//, '').replace(/\/$/, '');
  }
}
