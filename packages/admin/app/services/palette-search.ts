import { AdminApi } from '@/lib/api';
import { AdminServices } from '@/lib/admin-services';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminNavText } from '@/lib/i18n/admin-nav-text';
import { SearchWords } from '@/lib/search-words';
import { NavUtils } from '@/lib/nav-utils';
import { FeaturePageLink } from '@/components/features/feature-page-link';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IPaletteRow } from '@/app/services/interfaces/palette-row.interface';
import { IPaletteSources } from '@/app/services/interfaces/palette-sources.interface';

/**
 * What the big search finds: the console's pages, by their own name first and then by the section they
 * are in or what their list says it holds, and the records whose name, number or email holds the words.
 */
export class PaletteSearch {
  /** How long typing rests before the records are asked for. */
  static readonly REST_MS = 250;
  /** The api answers nothing for a single character. */
  private static readonly MIN_RECORD_QUERY = 2;

  static pages(sources: IPaletteSources, query: string): IPaletteRow[] {
    const typed = new SearchWords(query);
    const seen = new Set<string>();
    const named: IPaletteRow[] = [];
    const described: IPaletteRow[] = [];
    const add = (item: any, mount: string, hint?: string, about = ''): void => {
      const path = NavUtils.normalizePath(item?.path);
      const id = `${mount}|${path}`;
      const label = AdminNavText.label(item);
      if (!path || !label || seen.has(id)) return;
      const byName = typed.in(label);
      if (!byName && !typed.in(label, hint, item?.pluginLabel, about)) return;
      seen.add(id);
      (byName ? named : described).push({ id, label, hint: hint || PaletteSearch.owner(item, label), path, mount });
    };
    const { menus: { site, platform }, siteRows, siteMount, platformMount } = sources;
    const about = PaletteSearch.descriptions(sources.collections);
    for (const item of siteRows) {
      add(item, siteMount, undefined, about.get(NavUtils.normalizePath(item?.path)));
      for (const child of item.children || []) add(child, siteMount, AdminNavText.label(item), about.get(NavUtils.normalizePath(child?.path)));
    }
    for (const entry of site?.searchPages || []) add(entry.page, siteMount, AdminNavText.label(entry.section), about.get(NavUtils.normalizePath(entry.page?.path)));
    for (const page of PaletteSearch.withChildren(site?.settingsPages)) add(page, siteMount, site?.settings ? AdminNavText.label(site.settings) : undefined);
    for (const page of PaletteSearch.withChildren(platform)) add(page, platformMount, AdminI18n.t('shell.site.platform'));
    return [...named, ...described];
  }

  /** The site's features whose name or extension holds the words; each opens its own choice of who sees it. */
  static features(features: IConsoleFeature[], query: string, mount: string): IPaletteRow[] {
    const typed = new SearchWords(query);
    return query.trim() ? features.filter((feature) => typed.in(feature.name, feature.owner.name)).map((feature) => ({
      id: `feature|${feature.id}`, label: feature.name, hint: AdminI18n.t('nav.panel.who-sees-what'), path: FeaturePageLink.to(feature.id), mount,
    })) : [];
  }

  /** Empty when nothing matches or the search could not be asked: the pages are still offered. */
  static async records(query: string, collections: any[] | undefined, mount: string): Promise<IPaletteRow[]> {
    const words = query.trim();
    if (words.length < PaletteSearch.MIN_RECORD_QUERY) return [];
    const answer = await AdminApi.get(`${AdminConstants.ENDPOINTS.SYSTEM.SEARCH}?q=${encodeURIComponent(words)}`).catch(() => null);
    return (answer?.results ?? []).flatMap((result: any) => {
      const place = PaletteSearch.place(result, collections);
      if (!place) return [];
      const label = PaletteSearch.text(result.label) || `#${result.id}`;
      const detail = PaletteSearch.text(result.sublabel);
      return [{ id: `record|${result.source}|${result.id}`, label: detail && detail !== label ? `${label} · ${detail}` : label, hint: place.name, path: place.path, mount }];
    });
  }

  /** Where a found record opens; null for one this console has no page for. */
  private static place(result: any, collections: any[] | undefined): { path: string; name: string } | null {
    if (result.source === 'users') return { path: AdminConstants.ROUTES.USERS.DETAIL(result.id), name: AdminI18n.t('nav.items.users') };
    if (result.source === 'people') return { path: AdminConstants.ROUTES.PEOPLE.DETAIL(result.id), name: AdminI18n.t('nav.panel.people') };
    const collection = (collections || []).find((entry) => entry.pluginSlug === result.pluginSlug && entry.slug === result.source);
    if (!collection) return null;
    return { path: PaletteSearch.listPath(collection) + `/${result.id}`, name: PaletteSearch.text(collection.displayName || collection.label) };
  }

  private static listPath(collection: any): string {
    return `/${collection.pluginSlug}/${collection.shortSlug || collection.slug}`;
  }

  private static descriptions(collections: any[] | undefined): Map<string, string> {
    return new Map((collections || []).map((entry) => [NavUtils.normalizePath(PaletteSearch.listPath(entry)),
      `${PaletteSearch.text(entry.displayName)} ${PaletteSearch.text(entry.admin?.description)}`]));
  }

  /** The rows of a list, each followed by the pages it opens into. */
  private static withChildren(pages: any[] | null | undefined): any[] {
    return (pages || []).flatMap((page) => [page, ...(page?.children || [])]);
  }

  private static owner(item: any, label: string): string | undefined {
    const owner = String(item?.pluginLabel ?? '');
    return owner && owner !== label ? owner : undefined;
  }

  /** A name kept per language is a map; this is the one for the console's reader. */
  private static text(value: unknown): string {
    return AdminServices.getInstance().localization.resolveAnyString(value as any) || '';
  }
}
