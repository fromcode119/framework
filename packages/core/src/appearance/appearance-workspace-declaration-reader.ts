import { IAppearanceWorkspaceDeclaration } from '@core/appearance/interfaces/appearance-workspace-declaration.interface';
import { TenantKind } from '@core/tenant/tenant-kind';

/**
 * Reads the optional `workspace` block of an appearance.json; absent or shapeless → undefined.
 * A block that contradicts itself (a site with no theme, a workspace with one, an unknown kind) throws,
 * so the install refuses it instead of the "New site" form offering a preset that cannot be created.
 */
export class AppearanceWorkspaceDeclarationReader {
  private static readonly THEME = /^[a-z0-9][a-z0-9-]*$/;

  static read(manifest: unknown): IAppearanceWorkspaceDeclaration | undefined {
    const block = (manifest as { workspace?: unknown } | null)?.workspace;
    if (!block || typeof block !== 'object') return undefined;
    const raw = block as Record<string, unknown>;
    const plugins = Array.isArray(raw.plugins) ? raw.plugins.map((slug) => String(slug ?? '').trim().toLowerCase()).filter(Boolean) : [];
    const kindRaw = String(raw.kind ?? '').trim();
    const kind = kindRaw ? TenantKind.parse(kindRaw) : TenantKind.WORKSPACE;
    if (!kind) throw new Error(`The workspace block's kind "${kindRaw}" must be "workspace" or "site".`);
    const theme = String(raw.theme ?? '').trim().toLowerCase();
    if (kind.isSite && !theme) throw new Error('A workspace block of kind "site" must name the theme the site renders with.');
    if (kind.isWorkspace && theme) throw new Error('A workspace block of kind "workspace" has no storefront, so it takes no theme.');
    if (theme && !AppearanceWorkspaceDeclarationReader.THEME.test(theme)) throw new Error(`The workspace block's theme "${theme}" must be a theme slug: lowercase letters, digits and dashes.`);
    return {
      label: raw.label ? String(raw.label) : undefined,
      description: raw.description ? String(raw.description) : undefined,
      plugins: [...new Set(plugins)],
      kind,
      theme: theme || undefined,
    };
  }
}
