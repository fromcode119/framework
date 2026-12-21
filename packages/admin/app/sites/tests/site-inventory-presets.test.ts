import { describe, expect, it } from 'vitest';
import { SiteInventory } from '@/lib/tenants/site-inventory';

/**
 * A preset creates a workspace or a site with a theme. The "New site" form's workspace choices can apply
 * only the first kind; the sign-up card lists every one and says what each creates.
 */
describe('SiteInventory presets', () => {
  const inventory = SiteInventory.from({
    presets: [
      { id: 'console', label: 'Console', description: '', plugins: ['a'], appearance: 'console', kind: 'workspace', theme: '' },
      { id: 'shopfront', label: 'Shopfront', description: '', plugins: ['b'], appearance: 'shopfront', kind: 'site', theme: 'bloom' },
    ],
  });

  it('keeps the kind and the theme each preset declares', () => {
    expect(inventory.presets.map((preset) => [preset.id, preset.kind, preset.theme])).toEqual([['console', 'workspace', ''], ['shopfront', 'site', 'bloom']]);
  });

  it('offers the workspace form only the presets that make a workspace', () => {
    expect(inventory.workspacePresets.map((preset) => preset.id)).toEqual(['console']);
  });
});
