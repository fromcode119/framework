import { describe, expect, it } from 'vitest';
import { TenantKindPresets } from '@core/tenant/provisioning/tenant-kind-presets';
import { TenantKind } from '@core/tenant/tenant-kind';
import { AppearanceWorkspaceDeclarationReader } from '@core/appearance/appearance-workspace-declaration-reader';

describe('TenantKindPresets', () => {
  const appearances = [
    { slug: 'default', name: 'Default', version: '', builtIn: true },
    { slug: 'plain', name: 'Plain', version: '1', builtIn: false },
    { slug: 'acme', name: 'Acme console', version: '1', builtIn: false, workspace: { label: 'Acme — ops', description: 'Ops.', plugins: ['alpha', 'beta'] } },
    { slug: 'zed', name: 'Zed', version: '1', builtIn: false, workspace: { plugins: ['gamma'] } },
  ];

  it('offers one preset per appearance that declares a workspace, locked to that appearance', () => {
    const presets = TenantKindPresets.fromAppearances(appearances);
    expect(presets.map((p) => p.id)).toEqual(['acme', 'zed']);
    expect(presets[0].toJSON()).toEqual({ id: 'acme', label: 'Acme — ops', description: 'Ops.', plugins: ['alpha', 'beta'], appearance: 'acme', kind: 'workspace', theme: '' });
    expect(presets[1].label).toBe('Zed');
    expect(TenantKindPresets.find(presets, ' ZED ')?.appearance).toBe('zed');
    expect(TenantKindPresets.find(presets, 'plain')).toBeUndefined();
  });

  it('offers a site preset with the theme its appearance names', () => {
    const presets = TenantKindPresets.fromAppearances([
      { slug: 'shopfront', name: 'Shopfront', version: '1', namespace: '', builtIn: false, workspace: { plugins: ['alpha'], kind: TenantKind.SITE, theme: 'bloom' } },
    ]);
    expect(presets[0].kind).toBe(TenantKind.SITE);
    expect(presets[0].toJSON()).toMatchObject({ id: 'shopfront', kind: 'site', theme: 'bloom' });
  });

  it('reads the site kind and its theme from the manifest', () => {
    const block = AppearanceWorkspaceDeclarationReader.read({ workspace: { kind: 'Site', theme: ' Bloom ', plugins: ['alpha'] } });
    expect(block?.kind).toBe(TenantKind.SITE);
    expect(block?.theme).toBe('bloom');
    expect(AppearanceWorkspaceDeclarationReader.read({ workspace: { plugins: [] } })?.kind).toBe(TenantKind.WORKSPACE);
  });

  it('refuses a block that contradicts itself: a site with no theme, a workspace with one, an unknown kind', () => {
    expect(() => AppearanceWorkspaceDeclarationReader.read({ workspace: { kind: 'site', plugins: [] } })).toThrow(/must name the theme/);
    expect(() => AppearanceWorkspaceDeclarationReader.read({ workspace: { theme: 'bloom', plugins: [] } })).toThrow(/takes no theme/);
    expect(() => AppearanceWorkspaceDeclarationReader.read({ workspace: { kind: 'shop', plugins: [] } })).toThrow(/"workspace" or "site"/);
    expect(() => AppearanceWorkspaceDeclarationReader.read({ workspace: { kind: 'site', theme: '../x', plugins: [] } })).toThrow(/theme slug/);
  });

  it('reads the manifest block defensively: missing → undefined, slugs normalized and deduped', () => {
    expect(AppearanceWorkspaceDeclarationReader.read({ slug: 'x' })).toBeUndefined();
    expect(AppearanceWorkspaceDeclarationReader.read({ workspace: { plugins: [' Alpha', 'alpha', ''] } })).toEqual({ label: undefined, description: undefined, plugins: ['alpha'], kind: TenantKind.WORKSPACE, theme: undefined });
  });
});
