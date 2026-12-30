import { vi } from 'vitest';
import { AdminAssistantRuntimeEngine } from '@ai/admin-assistant-runtime-engine';

/** One page on a site, a model that answers from a script, and the engine between them. */
class Site {
  readonly page: Record<string, any> = {
    id: 7, title: 'Контакти', hours: '9–17', content: [{ type: 'hero', data: { title: 'Пишете ни', text: 'Дълъг текст' } }],
  };
  readonly saved: Array<Record<string, any>> = [];
  readonly chat = vi.fn();
  private readonly held: string[];

  constructor(answers: unknown[], held: string[] = ['content:read', 'content:write', 'system:view', 'system:manage']) {
    this.held = held;
    for (const answer of answers) this.chat.mockResolvedValueOnce({ content: JSON.stringify(answer), model: 'test' });
  }

  engine(): AdminAssistantRuntimeEngine {
    const pages = { slug: 'pages', shortSlug: 'pages', label: 'Pages', pluginSlug: 'site', raw: { slug: 'pages', fields: [{ name: 'title' }, { name: 'hours' }, { name: 'content' }] } };
    return new AdminAssistantRuntimeEngine({
      aiClient: { chat: this.chat },
      getCollections: () => [pages],
      findCollectionBySlug: (slug: string) => (slug === 'pages' ? pages : null),
      listContent: async () => ({ docs: [this.page], totalDocs: 1 }),
      resolveContent: async (_collection: unknown, selector: any) => (String(selector.id) === '7' ? this.page : null),
      createContent: async () => ({}),
      updateContent: async (_collection: unknown, _id: unknown, data: Record<string, any>) => {
        this.saved.push(data);
        return Object.assign(this.page, data);
      },
      getSetting: async () => ({ found: false, value: null }),
      upsertSetting: async () => undefined,
      holdsPermission: async (permission: string) => this.held.includes(permission),
    });
  }
}

const change = (data: Record<string, any>) => ({
  message: '', toolCalls: [{ tool: 'content.update', input: { collectionSlug: 'pages', id: '7', data }, title: 'Работно време', fieldNames: { hours: 'Работно време' } }],
});

describe('the assistant at work', () => {
  it('prepares a change asked for in Bulgarian, and writes nothing until it is approved', async () => {
    const site = new Site([
      { message: '', toolCalls: [{ tool: 'content.search_text', input: { query: '9–17' } }] },
      change({ hours: '10–18' }),
      { message: 'Подготвих новото работно време.', toolCalls: [] },
    ]);
    const engine = site.engine();
    const result = await engine.chat({ message: 'Смени работното време на 10–18' });

    expect(result.message).toBe('Подготвих новото работно време.');
    expect(result.actions).toHaveLength(1);
    expect(result.actions[0].preview?.rows).toEqual([{ field: 'hours', label: 'Работно време', before: '9–17', after: '10–18' }]);
    expect(site.saved).toEqual([]);

    const saved = await engine.executeActions({ actions: result.actions, dryRun: false });
    expect(saved.results[0].ok).toBe(true);
    expect(site.page.hours).toBe('10–18');

    await engine.executeActions({ actions: [saved.results[0].undo], dryRun: false });
    expect(site.page.hours).toBe('9–17');
  });

  it('changes one value inside a block and leaves the rest of the block as it was', async () => {
    const site = new Site([change({ 'content.0.data.title': 'Обадете ни се' }), { message: 'Готово за преглед.', toolCalls: [] }]);
    const engine = site.engine();
    const { actions } = await engine.chat({ message: 'Смени заглавието' });
    expect(actions[0].preview?.rows[0]).toMatchObject({ before: 'Пишете ни', after: 'Обадете ни се' });

    await engine.executeActions({ actions, dryRun: false });
    expect(site.page.content).toEqual([{ type: 'hero', data: { title: 'Обадете ни се', text: 'Дълъг текст' } }]);
  });

  it('never prepares a write that carries a shortened value back', async () => {
    const site = new Site([change({ hours: 'x [cut: 900 more characters]' }), { message: 'Не успях.', toolCalls: [] }]);
    expect((await site.engine().chat({ message: 'Смени' })).actions).toEqual([]);
  });

  it('offers and runs only what the person may do', async () => {
    const site = new Site([change({ hours: '10–18' }), { message: 'Нямам право.', toolCalls: [] }], ['content:read']);
    const engine = site.engine();
    expect((await engine.listTools()).map((tool) => tool.tool)).not.toContain('content.update');
    expect((await engine.chat({ message: 'Смени' })).actions).toEqual([]);

    const refused = await engine.executeActions({
      actions: [{ type: 'mcp_call', tool: 'content.update', input: { collectionSlug: 'pages', id: '7', data: { hours: '1' } } }] as any, dryRun: false,
    });
    expect(refused.success).toBe(false);
    expect(site.saved).toEqual([]);
  });

  it('does not let a promised change end with nothing to press', async () => {
    const site = new Site([
      { asked: 'change', message: 'Моля, потвърдете промяната.', toolCalls: [] },
      { asked: 'change', ...change({ hours: '10–18' }) },
      { asked: 'change', message: 'Подготвих го.', toolCalls: [] },
    ]);
    const result = await site.engine().chat({ message: 'Смени работното време на 10–18' });
    expect(result.message).toBe('Подготвих го.');
    expect(result.actions).toHaveLength(1);
  });

  it('refuses a name nobody reads inside a block and says what stands there', async () => {
    const { PathObjectHelpers } = await import('@ai/admin-assistant-runtime/helpers/path-object-helpers');
    const page = { title: { en: 'Contact' }, content: [{ type: 'text', data: { text: 'Работно време: 9–17' } }] };
    expect(() => PathObjectHelpers.expandPaths(page, { 'content.0.data.hours': '10–19' })).toThrow('Работно време: 9–17');
    expect(PathObjectHelpers.expandPaths(page, { 'content.0.data.text': 'x', 'title.bg': 'Контакти' })).toEqual({ title: { en: 'Contact', bg: 'Контакти' }, content: [{ type: 'text', data: { text: 'x' } }] });
  });

  it('does not answer about the site without looking at it', async () => {
    const site = new Site([
      { asked: 'look', message: 'Имаш десет страници.', toolCalls: [] },
      { asked: 'look', message: '', toolCalls: [{ tool: 'content.list', input: { collectionSlug: 'pages' } }] },
      { asked: 'look', message: 'Имаш една страница: Контакти.', toolCalls: [] },
    ]);
    expect((await site.engine().chat({ message: 'Кои страници имам?' })).message).toBe('Имаш една страница: Контакти.');
  });

  it('does not run the same call twice in one answer', async () => {
    const same = { message: '', toolCalls: [{ tool: 'content.search_text', input: { query: 'Контакти' } }] };
    const site = new Site([same, same, { message: 'Намерих я.', toolCalls: [] }]);
    await site.engine().chat({ message: 'Къде е Контакти?' });
    expect(site.chat.mock.calls[0][0].messages.map((entry: any) => entry.content).at(-1)).toContain('already made exactly this call');
  });

  it('keeps the request under the results, and does not go round in circles on an empty setting', async () => {
    const read = { asked: 'change', message: 'Кое име?', toolCalls: [{ tool: 'settings.get', input: { key: 'platform_name' } }] };
    const site = new Site([read, read, { asked: 'change', message: '', toolCalls: [{ tool: 'settings.set', input: { key: 'platform_name', value: 'Портал' } }] }, { message: '', toolCalls: [] }]);
    const result = await site.engine().chat({ message: 'Смени името на „Портал“', locale: 'bg' });
    const told = (turn: number) => site.chat.mock.calls[turn][0].messages.map((entry: any) => entry.content);
    expect(told(1).some((text: string) => text.includes('empty now') && text.includes('the console is in Bulgarian') && text.includes('REQUEST:\nСмени името на „Портал“'))).toBe(true);
    expect(told(2).some((text: string) => text.includes('already made exactly this call') && text.includes('call the write tool now'))).toBe(true);
    expect(result.actions[0].preview?.rows[0]).toMatchObject({ before: '', after: 'Портал' });
    expect(result.message).toBe('');
  });

  it('says which fields there are when the model makes one up', async () => {
    const site = new Site([
      change({ 'price.0.data.value': '59' }),
      { message: '', toolCalls: [{ tool: 'content.search_text', input: { query: 'Контакти', collectionSlug: 'pages', fields: ['data.name'] } }] },
      { message: 'Няма такова поле.', toolCalls: [] },
    ]);
    const result = await site.engine().chat({ message: 'Смени цената' });
    expect(result.actions).toEqual([]);
    const told = site.chat.mock.calls[2][0].messages.map((entry: any) => entry.content);
    expect(told.some((text: string) => text.includes('Their fields are: title, hours, content.'))).toBe(true);
    expect(told.at(-1)).toContain('"field":"title"');
  });

  it('never shows a path as the name of a field', async () => {
    const { AgentChangePreview } = await import('@ai/admin-assistant-runtime/agent/agent-change-preview');
    const labels = (fieldNames: Record<string, string>, field: string) => AgentChangePreview.from({ tool: 'x', input: {}, title: 'x', fieldNames }, { changedFields: [{ field, before: 1, after: 2 }] }, [{ name: 'content', label: 'Page content' }]).rows[0].label;
    expect([labels({}, 'content.0.data.text'), labels({ site_name: 'Име' }, 'site_name'), labels({}, 'site_name')]).toEqual(['Page content', 'Име', 'Site name']);
  });

  it('does not settle for asking again after it has found the record', async () => {
    const site = new Site([
      { asked: 'change', message: 'Сигурни ли сте?', toolCalls: [] },
      { asked: 'look', message: '', toolCalls: [{ tool: 'content.search_text', input: { query: 'Контакти' } }] },
      { asked: 'talk', message: 'Натиснете „Продължи“.', toolCalls: [] },
      { asked: 'change', ...change({ hours: '10–18' }) },
      { asked: 'change', message: 'Подготвих го.', toolCalls: [] },
    ]);
    expect((await site.engine().chat({ message: 'Смени работното време на 10–18' })).actions).toHaveLength(1);
  });

  it('reminds once, and accepts that something is missing', async () => {
    const site = new Site([{ asked: 'change', message: 'Готово?', toolCalls: [] }, { asked: 'change', message: 'На колко часа?', toolCalls: [] }]);
    const result = await site.engine().chat({ message: 'Смени работното време' });
    expect(result.message).toBe('На колко часа?');
    expect(site.chat).toHaveBeenCalledTimes(2);
  });

  it('finds words in any alphabet', async () => {
    const site = new Site([
      { message: '', toolCalls: [{ tool: 'content.search_text', input: { query: 'КОНТАКТИ' } }] },
      { message: '', toolCalls: [{ tool: 'content.search_text', input: { query: 'няма такова' } }] },
      { message: 'Намерих я.', toolCalls: [] },
    ]);
    await site.engine().chat({ message: 'Къде пише „Контакти“?' });
    const told = site.chat.mock.calls[0][0].messages.map((entry: any) => entry.content);
    expect(told.at(-3)).toContain('"recordId":7');
    expect(told.at(-1)).toContain('"totalMatches":0');
  });

  it('finds a record by its name when the address was guessed, or says which records there are', async () => {
    const site = new Site([
      { message: '', toolCalls: [{ tool: 'content.resolve', input: { collectionSlug: 'pages', entrySlug: 'контакти' } }] },
      { message: '', toolCalls: [{ tool: 'content.resolve', input: { collectionSlug: 'pages', entrySlug: 'kontakt' } }] },
      { message: 'Намерих я.', toolCalls: [] },
    ]);
    await site.engine().chat({ message: 'Покажи страница Контакти' });
    const told = site.chat.mock.calls[0][0].messages.map((entry: any) => entry.content);
    expect(told.at(-3)).toContain('"hours":"9–17"');
    expect(told.at(-1)).toContain('"records":[{"id":7,"name":"Контакти"}]');
  });

  it('asks the older kinds of action for the same permission as the tools', async () => {
    const engine = new Site([], ['content:read']).engine();
    const { results } = await engine.executeActions({
      actions: [{ type: 'update_setting', key: 'ai.model', value: 'x' }, { type: 'create_content', collectionSlug: 'pages', data: {} }] as any, dryRun: false,
    });
    expect(results.map((entry: any) => entry.error)).toEqual(['Not permitted', 'Not permitted']);
  });

  it('shows an answer that is not the agreed JSON as what the model said', async () => {
    const site = new Site([]);
    site.chat.mockResolvedValueOnce({ content: 'Здравей!', model: 'test' });
    expect((await site.engine().chat({ message: 'Здравей' })).message).toBe('Здравей!');
  });

  it('asks again for an answer written in broken JSON, and never shows it', async () => {
    const site = new Site([]);
    const broken = "{'asked': 'look', 'toolCalls': [{'tool': 'content.list', 'input': {}}], 'message': ''}";
    site.chat.mockResolvedValueOnce({ content: broken, model: 'test' })
      .mockResolvedValueOnce({ content: JSON.stringify({ asked: 'talk', message: 'Здравей!', toolCalls: [] }), model: 'test' });
    expect((await site.engine().chat({ message: 'Здравей' })).message).toBe('Здравей!');

    site.chat.mockResolvedValue({ content: broken, model: 'test' });
    await expect(site.engine().chat({ message: 'Здравей' })).rejects.toThrow('agreed form');
  });

  it('finds every record that lacks a value, however many there are, and says when a list is not whole', async () => {
    const { ContentListTool } = await import('@ai/admin-assistant-runtime/helpers/content-list-tool');
    const all = Array.from({ length: 250 }, (_, index) => ({ id: index + 1, title: `Стр. ${index + 1}`, about: index % 100 === 99 ? { bg: ' ' } : { bg: 'текст' }, content: [] }));
    const pages = { slug: 'pages', raw: { fields: [{ name: 'title' }, { name: 'about' }] } };
    const tool = ContentListTool.build({
      findCollectionBySlug: () => pages,
      listContent: async (_collection: unknown, { limit, offset }: any) => ({ docs: all.slice(offset, offset + limit), totalDocs: all.length }),
    } as any);
    const call = (input: Record<string, any>) => tool.handler({ collectionSlug: 'pages', ...input }, {}) as Promise<any>;

    expect(await call({ emptyField: 'about' })).toMatchObject({ checked: 250, found: 2, docs: [{ id: 100, title: 'Стр. 100' }, { id: 200, title: 'Стр. 200' }] });
    expect(await call({ equals: { title: 'Стр. 7' } })).toMatchObject({ found: 1, docs: [{ id: 7 }] });
    expect((await call({})).note).toContain('records 1 to 20 of 250');
    expect((await call({ fields: ['title'], offset: 200 }))).toMatchObject({ docs: { length: 50 } });
    await expect(call({ emptyField: 'seo' })).rejects.toThrow('Their fields are: title, about.');
  });
});
