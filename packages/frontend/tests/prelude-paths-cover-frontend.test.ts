import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';

/**
 * The native renderer's prelude is translated from frontend source with its own tsconfig. A framework package the
 * frontend maps to its source but the prelude does not is resolved to a built `dist` the image never builds, and every
 * native page then fails with "has no runtime export". Each `@fromcode119/*` mapping of the frontend must be mapped for
 * the prelude too.
 */
describe('prelude tsconfig paths', () => {
  const read = (file: string): Record<string, string[]> => {
    const json = ts.parseConfigFileTextToJson(file, fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).config;
    return json.compilerOptions.paths;
  };

  it('maps every framework package the frontend maps', () => {
    const frontend = Object.keys(read('tsconfig.json')).filter((key) => key.startsWith('@fromcode119/'));
    const prelude = new Set(Object.keys(read('lyite/tsconfig.prelude.json')));
    const missing = frontend.filter((key) => !prelude.has(key) && !key.startsWith('@fromcode119/admin'));
    expect(missing).toEqual([]);
  });
});
