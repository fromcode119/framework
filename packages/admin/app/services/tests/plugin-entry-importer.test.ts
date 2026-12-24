import { PluginEntryImporter } from '@/app/services/plugin-entry-importer';

describe('PluginEntryImporter', () => {
  const rest = async (): Promise<void> => undefined;

  it('asks again, at a new address, until a restarting server hands the entry over', async () => {
    const asked: string[] = [];
    const load = async (url: string) => {
      asked.push(url);
      if (asked.length < 4) throw new TypeError('Failed to fetch dynamically imported module');
      return { ok: true };
    };
    await expect(new PluginEntryImporter(load, async () => false, rest).import('/a.js?v=1')).resolves.toEqual({ ok: true });
    expect(asked).toEqual(['/a.js?v=1', '/a.js?v=1&try=1', '/a.js?v=1&try=2', '/a.js?v=1&try=3']);
  });

  it('reports an entry the server hands over but that does not run', async () => {
    let asked = 0;
    const load = async () => { asked += 1; throw new Error('broken build'); };
    await expect(new PluginEntryImporter(load, async () => true, rest).import('/a.js')).rejects.toThrow('broken build');
    expect(asked).toBe(2);
  });

  it('gives up on a server that never comes back', async () => {
    const load = async () => { throw new Error('away'); };
    await expect(new PluginEntryImporter(load, async () => false, rest).import('/a.js')).rejects.toThrow('away');
  });
});
