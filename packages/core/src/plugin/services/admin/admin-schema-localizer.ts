import { StringUtils } from '@core/utils/string-utils';
import { AdminIntegrationLocalizer } from '@core/plugin/services/admin/admin-integration-localizer';
import { AdminListViewLocalizer } from '@core/plugin/services/admin/admin-list-view-localizer';

/**
 * A plugin's admin text in the console's language, from that plugin's own dictionary.
 *
 * Collection names, field labels, settings labels and menu entries are declared in English. Each has a
 * conventional key in the plugin's dictionary; a key the dictionary has replaces the literal, and a key
 * it lacks leaves the literal as it is — a plugin translates as much as it has translated, never less.
 *
 *   admin.label | groups.<group-slug>                 the plugin's short name (nav dropdown); a nav group heading
 *   admin.menu.<last-path-segment>                     a menu entry that is not a collection list (`overview` for the root)
 *   admin.collections.<collection>.label | description | createTitle   its name (also its menu entry), what fills it, the whole heading of a new record
 *   admin.collections.<collection>.tabs.<name>         admin tabs / sections (`.sections.<name>.label|description`)
 *   admin.collections.<collection>.fields.<field>.label | description | placeholder | patternNote | zeroLabel | unit
 *   admin.collections.<collection>.fields.<field>.options.<value>
 *   admin.collections.<collection>.fields.<field>.confirm.<value>         what choosing a status option does
 *   admin.collections.<collection>.fields.<field>.keyLabels.<key> | valueLabels.<value>   a field's key names and stored words, over `admin.keyLabels|valueLabels`
 *   admin.collections.<collection>.fields.<field>.fields.<sub-field>…   group / array sub-fields
 *   admin.collections.<collection>.sections.<heading-slug>.label         a field's `admin.section` heading
 *   admin.collections.<collection>.recordLinks.title | emptyHint | parts.<term>.empty   the related-records panel's words; record.steps.<name>   a stage of the record
 *   admin.collections.<collection>.views.<key>.label | description      a list view's title (AdminListViewLocalizer)
 *   admin.settings.tabs.<id> | groups.<id> | sections.<name>.label | description | fields.<field>.…   the settings form
 *   admin.widgets.<id>.label | description                              a dashboard widget; roles.<role>.label | description   a role the plugin declares
 *   admin.integrations.<type>…                                          Settings → Integrations (AdminIntegrationLocalizer); personalData… is AdminPersonalDataLocalizer's
 *
 * `lookup(pluginSlug, key)` answers the translation or '' — the caller binds it to one locale.
 */
export class AdminSchemaLocalizer {
  constructor(
    private readonly lookup: (pluginSlug: string, key: string) => string,
    /** The entries a dictionary holds under a key — how a structured field's key names are found without being listed in code. */
    private readonly block: (pluginSlug: string, key: string) => Record<string, string> = () => ({}),
    /** A settings text the plugin already worded through its own `settings.*` keys, found by its English. */
    private readonly worded: (pluginSlug: string, english: string) => string = () => '',
  ) {}

  collection<T extends Record<string, any>>(pluginSlug: string, collection: T): T {
    const base = `admin.collections.${AdminSchemaLocalizer.collectionKey(collection)}`;
    const admin = collection.admin ? {
      ...collection.admin,
      ...(collection.admin.description ? { description: this.text(pluginSlug, `${base}.description`, collection.admin.description) } : {}),
      createTitle: this.lookup(pluginSlug, `${base}.createTitle`) || collection.admin.createTitle,
      tabs: this.labelled(pluginSlug, `${base}.tabs`, collection.admin.tabs),
      sections: this.sections(pluginSlug, `${base}.sections`, collection.admin.sections),
      ...AdminListViewLocalizer.localize(collection.admin.list, (key, value) => this.text(pluginSlug, `${base}.${key}`, value)),
      ...(collection.admin.record?.steps ? { record: { ...collection.admin.record, steps: this.labelled(pluginSlug, `${base}.record.steps`, collection.admin.record.steps) } } : {}),
      ...(collection.admin.recordLinks ? {
        recordLinks: {
          ...collection.admin.recordLinks,
          title: this.text(pluginSlug, `${base}.recordLinks.title`, collection.admin.recordLinks.title),
          emptyHint: this.text(pluginSlug, `${base}.recordLinks.emptyHint`, collection.admin.recordLinks.emptyHint),
          parts: this.recordParts(pluginSlug, base, collection.admin.recordLinks.parts),
        },
      } : {}),
    } : collection.admin;
    const adminLayout = collection.adminLayout ? {
      ...collection.adminLayout,
      tabs: this.labelled(pluginSlug, `${base}.tabs`, collection.adminLayout.tabs),
      sections: this.sections(pluginSlug, `${base}.sections`, collection.adminLayout.sections),
    } : collection.adminLayout;
    return {
      ...collection,
      displayName: this.text(pluginSlug, `${base}.label`, collection.displayName),
      fields: this.fields(pluginSlug, `${base}.fields`, collection.fields, `${base}.sections`),
      ...(admin ? { admin } : {}),
      ...(adminLayout ? { adminLayout } : {}),
    };
  }

  /** The name, description and category an operator reads in the plugin list — `admin.label`, `admin.description`, `admin.category`. */
  manifest<T extends Record<string, any>>(pluginSlug: string, manifest: T): T {
    return {
      ...manifest,
      name: this.text(pluginSlug, 'admin.label', manifest.name),
      description: this.text(pluginSlug, 'admin.description', manifest.description),
      category: this.text(pluginSlug, 'admin.category', manifest.category),
    };
  }

  settings<T extends Record<string, any>>(pluginSlug: string, schema: T): T {
    return {
      ...schema,
      tabs: Array.isArray(schema.tabs)
        ? schema.tabs.map((tab: any) => ({ ...tab, label: this.text(pluginSlug, `admin.settings.tabs.${tab?.id}`, tab?.label) }))
        : schema.tabs,
      groups: Array.isArray(schema.groups)
        ? schema.groups.map((group: any) => ({ ...group, label: this.text(pluginSlug, `admin.settings.groups.${group?.id}`, group?.label) }))
        : schema.groups,
      sections: this.sections(pluginSlug, 'admin.settings.sections', schema.sections),
      fields: this.fields(pluginSlug, 'admin.settings.fields', schema.fields, 'admin.settings.sections'),
    };
  }

  /** An integration type with its providers and their settings — see {@link AdminIntegrationLocalizer}. */
  integration<T extends Record<string, any>>(summary: T): T {
    return new AdminIntegrationLocalizer(this.lookup).type(summary);
  }

  /** The dashboard widgets a plugin declares — `admin.widgets.<id>.label|description`. */
  widgets(pluginSlug: string, widgets: any[] | undefined): any[] | undefined {
    if (!Array.isArray(widgets)) return widgets;
    return widgets.map((widget) => ({
      ...widget,
      label: this.text(pluginSlug, `admin.widgets.${widget?.id}.label`, widget?.label),
      description: this.text(pluginSlug, `admin.widgets.${widget?.id}.description`, widget?.description),
    }));
  }

  /** Menu entries and their groups; the framework's own entries (`pluginSlug: 'system'`) are the console's to translate. */
  menu(items: any[], adminLabelOf: (pluginSlug: string) => string): any[] {
    return (items || []).map((item) => {
      const slug = String(item?.pluginSlug || '');
      if (!slug || slug === 'system') return item;
      const next: Record<string, any> = { ...item };
      if (item.group) {
        // The group as declared, kept beside its translation: the console sorts and files sections by
        // this key, so "Platform" and "Платформа" are one group and the order does not change with language.
        next.groupKey = item.groupKey || StringUtils.slugify(item.group, '');
        next.group = this.text(slug, `admin.groups.${StringUtils.slugify(item.group, '')}`, item.group);
      }
      next.label = this.menuLabel(slug, item, adminLabelOf(slug));
      // The plugin's own name, translated: inside a shared area the menu draws one row per plugin
      // and names it with this, so a block of pages is never named after whichever page sorts first.
      next.pluginLabel = this.text(slug, 'admin.label', adminLabelOf(slug));
      // A block is named by the plugin that OWNS that work, in its own dictionary — never by the
      // plugin whose page happens to be read under it.
      if (item.blockOwnerSlug) next.blockLabel = this.text(String(item.blockOwnerSlug), 'admin.label', item.blockLabel);
      // An AREA's row is named by the area, in the reader's language — not by the plugin that happens
      // to own its first page. Without this the row would read the raw area key above its own pages.
      if (item.isArea && next.group) next.label = next.group;
      if (Array.isArray(item.children)) next.children = this.menu(item.children, adminLabelOf);
      return next;
    });
  }

  /**
   * The secondary panel's plugin entries (`admin.panel.<item id>.label | description`, else the menu or
   * collection key of its path) and their group headings. The framework's own entries are the console's.
   */
  panel<T extends Record<string, any>>(payload: T, systemPlugin: string): T {
    if (!payload || typeof payload !== 'object') return payload;
    const localizeItem = (item: any) => {
      const slug = String(item?.sourcePlugin || '');
      if (!slug || slug === systemPlugin) return item;
      const segment = String(item?.path || '').split('/').filter(Boolean).pop() || '';
      const byPath = segment
        ? (this.lookup(slug, `admin.menu.${segment === slug ? 'overview' : segment}`) || this.lookup(slug, `admin.collections.${segment}.label`))
        : '';
      return {
        ...item,
        label: this.lookup(slug, `admin.panel.${item.id}.label`) || byPath || item.label,
        description: this.text(slug, `admin.panel.${item.id}.description`, item.description),
        group: item.group ? this.text(slug, `admin.groups.${StringUtils.slugify(item.group, '')}`, item.group) : item.group,
      };
    };
    const itemsByContext: Record<string, any[]> = {};
    for (const [contextId, items] of Object.entries(payload.itemsByContext || {})) {
      itemsByContext[contextId] = (items as any[]).map(localizeItem);
    }
    return {
      ...payload,
      itemsByContext,
      globalItems: Array.isArray(payload.globalItems) ? payload.globalItems.map(localizeItem) : payload.globalItems,
    };
  }

  private menuLabel(pluginSlug: string, item: any, adminLabel: string): string {
    const label = String(item?.label ?? '');
    if (item?.isGroup || (adminLabel && label === adminLabel)) return this.text(pluginSlug, 'admin.label', label);
    const byCollection = item?.collectionKey ? this.lookup(pluginSlug, `admin.collections.${item.collectionKey}.label`) : '';
    if (byCollection) return byCollection;
    const last = String(item?.path || '').split('/').filter(Boolean).pop() || '';
    if (!last) return label;
    // The plugin's own root (`/<slug>`) is its overview page.
    const segment = last === pluginSlug ? 'overview' : last;
    return this.lookup(pluginSlug, `admin.menu.${segment}`) || this.lookup(pluginSlug, `admin.collections.${segment}.label`) || label;
  }

  private fields(pluginSlug: string, base: string, fields: any[] | undefined, sectionsBase: string): any[] | undefined {
    if (!Array.isArray(fields)) return fields;
    return fields.map((field) => {
      const name = String(field?.name || '');
      if (!name) return field;
      // A field another plugin added (`extend`) speaks that plugin's words, from `admin.extendedFields`.
      const extender = field.extendedBy && field.extendedBy !== pluginSlug ? String(field.extendedBy) : '';
      if (extender) {
        const [translated] = this.fields(extender, 'admin.extendedFields', [{ ...field, extendedBy: undefined }], 'admin.extendedFields.sections') ?? [field];
        return { ...translated, extendedBy: extender };
      }
      const key = `${base}.${name}`;
      const next: Record<string, any> = {
        ...field,
        label: this.text(pluginSlug, `${key}.label`, field.label),
        placeholder: this.text(pluginSlug, `${key}.placeholder`, field.placeholder),
      };
      if (field.admin) {
        next.admin = {
          ...field.admin,
          description: AdminSchemaLocalizer.fill(this.text(pluginSlug, `${key}.description`, field.admin.description), field.admin.descriptionValues),
          // A relationship or tag field declares its placeholder here, not at the top level.
          ...(field.admin.placeholder ? { placeholder: this.text(pluginSlug, `${key}.placeholder`, field.admin.placeholder) } : {}),
          // The editor groups fields under this heading; one translation per heading, shared by its fields.
          section: this.text(pluginSlug, `${sectionsBase}.${StringUtils.slugify(field.admin.section, '')}.label`, field.admin.section),
          // The heading as declared, kept beside its translation (like a menu group's `groupKey`): what a
          // section's slots are named by, so a plugin fills "payment" whatever language the console speaks.
          ...(field.admin.section ? { sectionKey: field.admin.sectionKey || StringUtils.slugify(field.admin.section, '') } : {}),
          // The words under the box when the value is not the shape the runtime accepts. Shown to the
          // operator like a description, so it is translated like one; left in the schema's English it
          // was the one English sentence on a Bulgarian form, and only where something had gone wrong.
          ...(field.admin.patternNote ? { patternNote: this.text(pluginSlug, `${key}.patternNote`, field.admin.patternNote) } : {}),
          ...(field.admin.zeroLabel ? { zeroLabel: this.text(pluginSlug, `${key}.zeroLabel`, field.admin.zeroLabel) } : {}), ...(field.admin.unit ? { unit: this.text(pluginSlug, `${key}.unit`, field.admin.unit) } : {}),
          ...(field.admin.fallback ? { fallback: this.fallback(pluginSlug, `${key}.emptyMeans`, field.admin.fallback) } : {}),
          ...(Array.isArray(field.admin.tableLayout) ? { tableLayout: field.admin.tableLayout.map((column: any) => (column?.empty
            ? { ...column, empty: this.text(pluginSlug, `${key}.tableEmpty.${column.key}`, column.empty) } : column)) } : {}),
        };
      }
      // A field's key names and stored words: the plugin's dictionary, over the ones the schema declares.
      const words = Object.fromEntries(['keyLabels', 'valueLabels'].map((kind) => [kind, { ...(field.admin?.[kind] ?? {}), ...this.block(pluginSlug, `${key}.${kind}`) }] as const).filter(([, block]) => Object.keys(block).length));
      if (Object.keys(words).length) next.admin = { ...(next.admin ?? {}), ...words };
      if (Array.isArray(field.options)) {
        next.options = field.options.map((option: any) => (option && typeof option === 'object'
          ? {
            ...option,
            label: this.text(pluginSlug, `${key}.options.${option.value}`, option.label),
            ...(option.confirm ? { confirm: this.text(pluginSlug, `${key}.confirm.${option.value}`, option.confirm) } : {}),
          }
          : option));
      }
      if (Array.isArray(field.fields)) next.fields = this.fields(pluginSlug, `${key}.fields`, field.fields, sectionsBase);
      return next;
    });
  }

  /**
   * What an empty field means, per rule — `emptyMeans.<settingKey>` — so the line the editor prints
   * under an empty box is in the console's language too.
   */
  private fallback(pluginSlug: string, base: string, rules: any): any {
    const translate = (rule: any) => (rule && typeof rule === 'object'
      ? { ...rule, emptyMeans: this.text(pluginSlug, `${base}.${rule.settingKey}`, rule.emptyMeans) }
      : rule);
    return Array.isArray(rules) ? rules.map(translate) : translate(rules);
  }

  private labelled(pluginSlug: string, base: string, entries: any[] | undefined): any[] | undefined {
    if (!Array.isArray(entries)) return entries;
    return entries.map((entry) => ({ ...entry, label: this.text(pluginSlug, `${base}.${entry?.name}`, entry?.label) }));
  }

  /**
   * A part's section goes through the SAME key a field's `admin.section` does, so the two stay equal in
   * every language — the admin matches them by that heading.
   */
  private recordParts(pluginSlug: string, base: string, parts: Record<string, any> | undefined): Record<string, any> | undefined {
    if (!parts) return parts;
    const out: Record<string, any> = {};
    for (const [term, part] of Object.entries(parts)) {
      out[term] = {
        ...part,
        section: this.text(pluginSlug, `${base}.sections.${StringUtils.slugify(part?.section, '')}.label`, part?.section),
        // As a field's: a section only parts fill still names its slots by the heading as declared.
        sectionKey: part?.sectionKey || StringUtils.slugify(part?.section, ''),
        empty: this.text(pluginSlug, `${base}.recordLinks.parts.${term}.empty`, part?.empty),
      };
    }
    return out;
  }

  private sections(pluginSlug: string, base: string, entries: any[] | undefined): any[] | undefined {
    if (!Array.isArray(entries)) return entries;
    return entries.map((entry) => ({
      ...entry,
      label: this.text(pluginSlug, `${base}.${entry?.name}.label`, entry?.label),
      description: this.text(pluginSlug, `${base}.${entry?.name}.description`, entry?.description),
    }));
  }

  /** The translation, else the declared text untouched — including `undefined`, so no key is added. */
  private text<T>(pluginSlug: string, key: string, declared: T): T | string {
    // Only a plain string is translated: a locale map, a number or nothing is left exactly as declared.
    if (!declared || declared !== String(declared)) return declared;
    return this.lookup(pluginSlug, key) || (key.startsWith('admin.settings.') ? this.worded(pluginSlug, String(declared)) : '') || declared;
  }

  /**
   * A description naming a value only the running platform knows (an address to paste elsewhere) says
   * `{{name}}` in the dictionary and declares the value in `admin.descriptionValues`; the declared
   * description already carries it, so only a translation needs filling.
   */
  private static fill<T>(text: T | string, values: Record<string, unknown> | undefined): T | string {
    if (!values || text !== String(text)) return text;
    return String(text).replace(/\{\{(\w+)\}\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
  }

  static collectionKey(collection: Record<string, any>): string {
    return String(collection.shortSlug || collection.unprefixedSlug || collection.slug || '');
  }
}
