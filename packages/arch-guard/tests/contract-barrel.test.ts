import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ContractBarrel } from '../src/contract-barrel';

/** What the generated barrel publishes, and the hand-written lines the check rejects. */
describe('ContractBarrel', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'contract-barrel-'));
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (rel: string, body = 'export interface IX {}\n'): void => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), body);
  };

  write('pkg/tsconfig.json', JSON.stringify({ exclude: ['src/vite/**'] }));
  write('pkg/src/interfaces/b.interface.ts');
  write('pkg/src/enums/a.enum.ts', 'export class A {}\n');
  write('pkg/src/service.ts', 'export class Service {}\n');
  write('pkg/src/tests/t.interface.ts');
  write('pkg/src/browser-stubs/s.interface.ts');
  write('pkg/src/vite/v.interface.ts');
  const src = path.join(root, 'pkg/src');

  it('publishes every interface and enum, sorted, and nothing else', () => {
    expect(ContractBarrel.specifiers(src, '@pkg/')).toEqual(['@pkg/enums/a.enum', '@pkg/interfaces/b.interface']);
  });

  it('leaves out tests, browser stubs and what the package tsconfig excludes', () => {
    const text = ContractBarrel.render(src, '@pkg/');
    expect(text).not.toMatch(/tests|browser-stubs|vite/);
    expect(text.startsWith(ContractBarrel.MARKER)).toBe(true);
  });

  it('flags only the package\'s OWN contracts re-exported by hand', () => {
    write('pkg/src/index.ts', [
      "export * from '@pkg/interfaces/b.interface';",
      "export { Other } from '@fromcode119/other/enums/other.enum';",
      "export { Service } from '@pkg/service';",
    ].join('\n'));
    const found = ContractBarrel.handWritten([path.join(src, 'index.ts')], '@pkg/');
    expect(found.map((entry) => entry.line)).toEqual(["export * from '@pkg/interfaces/b.interface';"]);
  });
});
