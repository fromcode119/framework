import { describe, expect, it } from 'vitest';
import { ContextBridge } from '@fromcode119/react/context-bridge';
import { ProgramWorld } from '@/lib/ssr/program/program-world';

/** The native front asks for the world while a page is still being planned; the page must then find it, not build another. */
describe('ProgramWorld.boot', () => {
  it('builds the world once, whoever asks first, and again only after a build that failed', async () => {
    let built = 0;
    let broken = true;
    const imports = {
      theme: async () => {
        built += 1;
        if (broken) throw new Error('not loaded');
        ContextBridge.registerTheme('demo', { layouts: { DefaultLayout: () => null } });
      },
      plugins: {},
      provisions: null,
    };
    const request = { config: { activeTheme: { slug: 'demo', version: '1.0.0' }, plugins: [] } };
    await expect(ProgramWorld.boot(request, imports)).rejects.toThrow('not loaded');
    broken = false;
    expect(await Promise.all([ProgramWorld.boot(request, imports), ProgramWorld.boot(request, imports)])).toEqual([true, true]);
    expect(await ProgramWorld.boot(request, imports)).toBe(true);
    expect(built).toBe(2);
  });
});
