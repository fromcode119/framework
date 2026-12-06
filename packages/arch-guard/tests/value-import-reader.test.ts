import { describe, it, expect } from 'vitest';
import { ValueImportReader } from '../src/value-import-reader';

/**
 * The guards no longer read the `type` keyword, so this is what tells a value import from a type one.
 * Both directions are asserted: a reader that never reports a value would make every guard pass.
 */
describe('ValueImportReader', () => {
  const read = (text: string, module = 'react'): string[] =>
    ValueImportReader.valueImports(ValueImportReader.parse('probe.tsx', text), (specifier) => specifier === module).sort();

  it('ignores names used only in type positions', () => {
    expect(read([
      "import { ReactNode, CSSProperties } from 'react';",
      'export class Probe {',
      '  render(): ReactNode { return null; }',
      '  style: CSSProperties = {};',
      '  kind: typeof Probe | null = null;',
      '}',
    ].join('\n'))).toEqual([]);
  });

  it('ignores an interface named only in an implements clause', () => {
    expect(read("import { IContract } from './contract';\nexport class Probe implements IContract {}", './contract')).toEqual([]);
  });

  it('reports a name used as a value, by its exported name', () => {
    expect(read([
      "import { useState as useLocal, Fragment, ReactNode } from 'react';",
      'export class Probe { node: ReactNode = null; run() { useLocal(0); return Fragment; } }',
    ].join('\n'))).toEqual(['Fragment', 'useState']);
  });

  it('reports a default and a namespace import used as values', () => {
    expect(read("import React from 'react';\nexport class Probe { run() { return React.version; } }")).toEqual(['default']);
    expect(read("import * as R from 'react';\nexport class Probe { run() { return R.version; } }")).toEqual(['*']);
  });

  it('still honours an explicit type-only import', () => {
    expect(read("import type { Fragment } from 'react';\nexport class Probe { run() { return Fragment; } }")).toEqual([]);
  });

  it('lists the modules that survive compilation', () => {
    const source = ValueImportReader.parse('probe.ts', [
      "import './side-effect';",
      "import { IOnlyType } from './types';",
      "import { Used } from './values';",
      'export class Probe { value: IOnlyType = Used; }',
    ].join('\n'));
    expect(ValueImportReader.valueSpecifiers(source).sort()).toEqual(['./side-effect', './values']);
  });
});
