import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ThemeSsrBarrelImports } from '@/lib/ssr/theme-ssr-barrel-imports';

describe('ThemeSsrBarrelImports', () => {
  let root: string;
  let parentUrl: string;

  const makePackage = (name: string, manifest: Record<string, unknown>, barrel: string) => {
    const dir = join(root, 'node_modules', name);
    mkdirSync(join(dir, 'esm'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, ...manifest }));
    writeFileSync(join(dir, 'esm', 'index.js'), barrel);
  };

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'barrel-'));
    mkdirSync(join(root, 'plugins', 'shop', 'ui-ssr'), { recursive: true });
    parentUrl = pathToFileURL(join(root, 'plugins', 'shop', 'ui-ssr', 'entry.mjs')).href;
    makePackage('icons', { sideEffects: false, module: 'esm/index.js' },
      "export { default as Check, default as CheckIcon } from './a.js';\nexport { default as Truck } from './b.js';\nexport { make } from './make.js';\n");
    makePackage('effects', { sideEffects: true, module: 'esm/index.js' }, "export { default as A } from './a.js';\n");
    makePackage('mapped', { sideEffects: false, module: 'esm/index.js', exports: { '.': './x.js' } }, "export { default as A } from './a.js';\n");
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('replaces a named import with imports of the files that define the names', () => {
    const out = new ThemeSsrBarrelImports().rewrite('import { Check, Truck as Van } from "icons";\nuse(Check, Van);', parentUrl);
    expect(out).not.toContain('from "icons"');
    expect(out).toContain(`import { default as Check } from ${JSON.stringify(pathToFileURL(join(root, 'node_modules/icons/esm/a.js')).href)};`);
    expect(out).toContain(`import { default as Van } from ${JSON.stringify(pathToFileURL(join(root, 'node_modules/icons/esm/b.js')).href)};`);
    expect(out).toContain('use(Check, Van);');
  });

  it('keeps the name a file exports it under, and handles an alias the barrel lists', () => {
    const out = new ThemeSsrBarrelImports().rewrite("import {CheckIcon,make} from 'icons'", parentUrl);
    expect(out).toContain('import { default as CheckIcon }');
    expect(out).toContain('import { make as make }');
  });

  it('leaves the import alone when any name is not in the barrel', () => {
    const source = 'import { Check, Missing } from "icons";';
    expect(new ThemeSsrBarrelImports().rewrite(source, parentUrl)).toBe(source);
  });

  it('leaves default and namespace imports alone', () => {
    const source = 'import Icons from "icons";\nimport * as all from "icons";';
    expect(new ThemeSsrBarrelImports().rewrite(source, parentUrl)).toBe(source);
  });

  it('leaves a package alone unless it declares no side effects and no exports map', () => {
    const source = 'import { A } from "effects";\nimport { A as B } from "mapped";';
    expect(new ThemeSsrBarrelImports().rewrite(source, parentUrl)).toBe(source);
  });

  it('leaves relative, subpath and unresolvable specifiers alone', () => {
    const source = 'import { A } from "./a.js";\nimport { A as B } from "icons/sub";\nimport { C } from "nowhere";';
    expect(new ThemeSsrBarrelImports().rewrite(source, parentUrl)).toBe(source);
  });
});
