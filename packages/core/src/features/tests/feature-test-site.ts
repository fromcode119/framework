import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';

/** A site with made-up extensions: nothing here exists, which is the point — the platform must need no name. */
export class FeatureTestSite {
  readonly tables: Record<string, Record<string, any>[]> = {};
  readonly plugins = new Map<string, any>();
  theme: any = null;
  broken = false;
  private nextId = 1;

  readonly themeManager = { getActiveThemeManifest: () => this.theme };
  readonly db = {
    find: async (table: string, options: { where?: Record<string, unknown> } = {}) => this.rows(table).filter((row) => FeatureTestSite.matches(row, options.where)),
    findOne: async (table: string, where: Record<string, unknown>) => this.rows(table).find((row) => FeatureTestSite.matches(row, where)) ?? null,
    insert: async (table: string, row: Record<string, unknown>) => { this.rows(table).push({ id: this.nextId++, ...row }); },
    update: async (table: string, where: Record<string, unknown>, values: Record<string, unknown>) => {
      for (const row of this.rows(table)) if (FeatureTestSite.matches(row, where)) Object.assign(row, values);
    },
    delete: async (table: string, where: Record<string, unknown>) => { this.tables[table] = this.rows(table).filter((row) => !FeatureTestSite.matches(row, where)); },
    count: async (table: string, options: { where?: Record<string, unknown> } = {}) => this.rows(table).filter((row) => FeatureTestSite.matches(row, options.where)).length,
  };

  getPlugins(): any[] {
    return [...this.plugins.values()];
  }

  install(slug: string, features: unknown[], publicAPI: Record<string, unknown> = {}): void {
    this.plugins.set(slug, { state: PluginState.ACTIVE, manifest: { slug, name: slug.toUpperCase(), namespace: 'com.sample', features }, publicAPI });
  }

  rows(table: string): Record<string, any>[] {
    if (this.broken) throw new Error('database is down');
    return (this.tables[table] ??= []);
  }

  private static matches(row: Record<string, any>, where: Record<string, unknown> = {}): boolean {
    return Object.entries(where).every(([key, value]) => String(row[key]) === String(value));
  }
}
