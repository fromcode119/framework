import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { EmptyReExportPrune } from '../empty-re-export-prune';

/** Only a re-export of a module with no values is dropped; anything carrying a value stays. */
describe('EmptyReExportPrune', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'empty-re-export-'));
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
  const dist = path.join(root, 'dist');
  const emit = (rel: string, body: string): void => {
    fs.mkdirSync(path.dirname(path.join(dist, rel)), { recursive: true });
    fs.writeFileSync(path.join(dist, rel), body);
  };
  const empty = '"use strict";\nObject.defineProperty(exports, "__esModule", { value: true });\n//# sourceMappingURL=x.js.map';

  fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { outDir: 'dist', rootDir: 'src' } }));
  emit('a.interface.js', empty);
  emit('b.enum.js', '"use strict";\nObject.defineProperty(exports, "__esModule", { value: true });\nexports.B = void 0;\nclass B {}\nexports.B = B;\n');
  emit('only-types.js', '"use strict";\nObject.defineProperty(exports, "__esModule", { value: true });\n__exportStar(require("./a.interface"), exports);\n');
  emit('index.js', [
    '"use strict";',
    '__exportStar(require("./a.interface"), exports);',
    '__exportStar(require("./b.enum"), exports);',
    '__exportStar(require("./only-types"), exports);',
    '',
  ].join('\n'));

  it('drops re-exports of empty modules, repeating until a barrel of types is empty too', () => {
    expect(EmptyReExportPrune.apply(path.join(root, 'tsconfig.json'))).toBe(3);
    const index = fs.readFileSync(path.join(dist, 'index.js'), 'utf8');
    expect(index).toContain('require("./b.enum")');
    expect(index).not.toContain('a.interface');
    expect(index).not.toContain('only-types');
  });
});
