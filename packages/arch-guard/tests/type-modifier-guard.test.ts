import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TypeModifierGuard } from '../src/type-modifier-guard';

/** Both directions: a guard that never reports would pass every tree. */
describe('TypeModifierGuard', () => {
  const lines = (text: string): string[] => TypeModifierGuard.offendingLines('probe.ts', text);

  it('reports every spelling of the modifier', () => {
    expect(lines([
      "import type { IFoo } from './foo.interface';",
      "import { type IBar, Baz } from './bar';",
      "export type { IFoo } from './foo.interface';",
      "export { type IBar } from './bar';",
      "import type * as Types from './types';",
    ].join('\n')).map((line) => line.split(':')[0])).toEqual(['1', '2', '3', '4', '5']);
  });

  it('skips only the seed file a manifest declares, which Node loads without a bundler', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'type-modifier-'));
    const plugin = path.join(root, 'demo');
    fs.mkdirSync(plugin);
    fs.writeFileSync(path.join(plugin, 'manifest.json'), JSON.stringify({ seeds: 'seed.ts' }));
    fs.writeFileSync(path.join(plugin, 'seed.ts'), "import type { IDb } from './db';\n");
    fs.writeFileSync(path.join(plugin, 'other.ts'), "import type { IDb } from './db';\n");
    try {
      expect(TypeModifierGuard.scan([{ area: 'plugins', dir: root }]).map(({ file }) => path.basename(file))).toEqual(['other.ts']);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('accepts plain imports, export star and type declarations', () => {
    expect(lines([
      "import { IFoo } from './foo.interface';",
      "export * from './foo.interface';",
      'export type Alias = string;',
      'const text = "import type { X } from \'./x\'";',
    ].join('\n'))).toEqual([]);
  });
});
