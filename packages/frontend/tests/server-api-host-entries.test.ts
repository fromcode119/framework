import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, resolve } from 'node:path';

const FRONTEND = resolve(__dirname, '..');
const DOCUMENT_PLAN = resolve(FRONTEND, '../document-plan/src');
const SEAM = join(FRONTEND, 'lib/server-api/server-api.ts');

/**
 * The document logic in `@fromcode119/document-plan` reads the api through `ServerApiHost`, which the
 * storefront configures when its seam (`lib/server-api/server-api.ts`) is loaded. Next loads each route
 * on its own, so a route that reaches that logic without loading the seam answers every request with
 * "ServerApiHost is not configured". This walks each entry's static imports and fails for such a route.
 */
class EntryGraph {
  static entries(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return EntryGraph.entries(path);
      return /^(route\.ts|page\.tsx|layout\.tsx)$/.test(name) ? [path] : [];
    });
  }

  static reaches(entry: string): { seam: boolean; documentLogic: boolean } {
    const seen = new Set<string>();
    const pending = [entry];
    while (pending.length) {
      const file = pending.pop() as string;
      if (seen.has(file)) continue;
      seen.add(file);
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/^(?:import|export)\s(?:([^;]*?)\sfrom\s)?'([^']+)'/gms)) {
        if (!EntryGraph.kept(source, match[0], match[1])) continue;
        const next = EntryGraph.resolve(file, match[2]);
        if (next) pending.push(next);
      }
    }
    return { seam: seen.has(SEAM), documentLogic: [...seen].some((file) => ['resolution', 'proxy', 'plan'].some((dir) => file.startsWith(join(DOCUMENT_PLAN, dir)))) };
  }

  /**
   * Whether the compiled module still loads this import. TypeScript drops a named import none of whose names the file
   * uses, so `import { X } from '…'` with `X` unused loads nothing — which is how the document route stopped configuring
   * the host while this walk still saw the seam. A bare import and an `export … from` are always kept.
   */
  private static kept(source: string, statement: string, clause: string | undefined): boolean {
    if (!clause || statement.startsWith('export')) return true;
    const names = clause.replace(/[{}]/g, ' ').split(',').map((part) => part.trim().split(/\s+as\s+/).pop()?.replace(/^\*\s*as\s+/, '').trim() ?? '').filter(Boolean);
    const rest = source.replace(statement, '');
    return names.some((name) => new RegExp(`\\b${name.replace(/[$]/g, '\\$')}\\b`).test(rest));
  }

  private static resolve(from: string, specifier: string): string | null {
    const base = specifier.startsWith('@/') ? join(FRONTEND, specifier.slice(2))
      : specifier === '@fromcode119/document-plan' ? join(DOCUMENT_PLAN, 'index')
        : specifier.startsWith('.') ? normalize(join(dirname(from), specifier)) : null;
    if (!base) return null;
    return ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((ext) => base + ext).find((path) => existsSync(path)) ?? null;
  }
}

describe('every storefront entry that decides a document configures the api host', () => {
  it('loads the server api seam wherever it reaches the document logic', () => {
    const entries = [...EntryGraph.entries(join(FRONTEND, 'app')), join(FRONTEND, 'direct/direct-server.ts')];
    const unconfigured = entries.filter((entry) => {
      const reach = EntryGraph.reaches(entry);
      return reach.documentLogic && !reach.seam;
    });
    expect(unconfigured.map((entry) => entry.slice(FRONTEND.length + 1))).toEqual([]);
  });
});
