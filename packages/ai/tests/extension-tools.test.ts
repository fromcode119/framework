import { vi } from 'vitest';
import { McpSchema, McpToolRegistry } from '@fromcode119/mcp';
import { AdminAssistantRuntimeEngine } from '@ai/admin-assistant-runtime-engine';
import { AssistantChangePart } from '@ai/api/helpers/assistant-change-part';
import { ExtensionToolsService } from '@ai/api/forge/extension-tools-service';

/** A shop whose extension can settle an order, one this site does not run, and a scripted model. */
class Shop {
  readonly settle = vi.fn(async (_input?: Record<string, any>, _context?: Record<string, any>): Promise<any> => ({ ok: true }));
  readonly chat = vi.fn();
  private readonly registry = new McpToolRegistry();

  constructor(answers: unknown[] = [], private readonly held = ['content:read', 'content:write', 'system:view', 'system:manage']) {
    for (const answer of answers) this.chat.mockResolvedValueOnce({ content: JSON.stringify(answer), model: 'test' });
    const order = McpSchema.object({ number: McpSchema.string(), note: McpSchema.string() }, ['number']);
    this.registry.register('shop', [
      { tool: 'shop.orders.get', readOnly: true, permission: 'system:view', inputSchema: order, handler: async ({ number }: any = {}) => { if (number !== 'A-21') throw new Error(`No order ${number}.`); return { id: 21, orderNumber: 'A-21' }; } },
      { tool: 'shop.products.get', readOnly: true, permission: 'system:view', inputSchema: McpSchema.object({ id: McpSchema.string() }, ['id']), handler: async ({ id }: any = {}) => ({ id, name: `Продукт ${id}` }) },
      { tool: 'shop.orders.add', title: 'Add products', permission: 'content:write', inputSchema: McpSchema.object({ items: McpSchema.array(McpSchema.object({ productId: McpSchema.number(), count: McpSchema.number() })) }), handler: async () => ({}) },
      { tool: 'shop.orders.settle', title: 'Mark as paid', permission: 'system:manage', inputSchema: order, handler: this.settle },
    ]);
    this.registry.register('other', [{ tool: 'other.things.list', readOnly: true, permission: 'system:view', inputSchema: McpSchema.object({}), handler: async () => ({}) }]);
  }

  engine(): AdminAssistantRuntimeEngine {
    const orders = { slug: 'shop_orders', shortSlug: 'orders', label: 'Orders', pluginSlug: 'shop', raw: { fields: [] } };
    const service = new ExtensionToolsService({
      getPlugins: () => [{ state: 'active', manifest: { slug: 'shop' } }, { state: 'inactive', manifest: { slug: 'other' } }],
      i18n: { translateOrFallback: (key: string, fallback: string, _params: unknown, locale: string) => (locale === 'bg' && key === 'shop.admin.mcp.orders.settle' ? 'Отбелязване като платена' : fallback) },
    } as any, this.registry);
    return new AdminAssistantRuntimeEngine({
      aiClient: { chat: this.chat }, getCollections: () => [orders], findCollectionBySlug: (slug: string) => (slug === 'orders' ? orders : null),
      getSetting: async () => ({ found: false, value: null }), upsertSetting: async () => undefined, createContent: async () => ({}),
      holdsPermission: async (permission: string) => this.held.includes(permission),
      resolveAdditionalTools: () => service.buildTools({ id: 5 }),
    } as any);
  }

  static call(tool: string, input: Record<string, any>) {
    return { asked: 'change', message: '', toolCalls: [{ tool, input, title: 'Бележка', fieldNames: { number: 'Поръчка' } }] };
  }
}

describe('what an extension lets the assistant do', () => {
  it('is only prepared, under the extension\'s own name for it, and done when the person saves', async () => {
    const shop = new Shop([Shop.call('shop.orders.get', { number: 'A-21' }), Shop.call('shop.orders.settle', { number: 'A-21' }), { message: 'Готово за преглед.', toolCalls: [] }]);
    const { actions } = await shop.engine().chat({ message: 'Поръчка A-21 е платена', locale: 'bg' });
    expect(shop.settle).not.toHaveBeenCalled();
    expect(actions).toHaveLength(1);
    expect(actions[0].preview).toMatchObject({
      title: 'Отбелязване като платена', recordName: 'A-21', target: { path: '/shop/orders/21' },
      rows: [{ label: 'Отбелязване като платена', operation: true, after: undefined }],
    });
    expect(AssistantChangePart.isSeparable({ action: actions[0] } as any)).toBe(false);

    const context = { user: { id: 5 }, headers: { cookie: 'secret' }, cookies: { session: 'secret' } };
    await shop.engine().executeActions({ actions, dryRun: true, context });
    expect(shop.settle).not.toHaveBeenCalled();
    expect((await shop.engine().executeActions({ actions, dryRun: false, context })).results[0].ok).toBe(true);
    expect(shop.settle.mock.calls).toEqual([[{ number: 'A-21' }, { user: { id: 5 } }]]);
  });

  it('offers neither the tools of an extension the site does not run nor those the person may not use', async () => {
    const names = async (shop: Shop) => (await shop.engine().listTools()).map((entry: any) => entry.tool).filter((name: string) => /^(shop|other)/.test(name));
    expect(await names(new Shop())).toEqual(['shop.orders.get', 'shop.products.get', 'shop.orders.add', 'shop.orders.settle']);
    expect(await names(new Shop([], ['content:read', 'system:view']))).toEqual(['shop.orders.get', 'shop.products.get']);
  });

  it('names the records it points at by number, and asks once for the words of the rest', async () => {
    const without = Shop.call('shop.orders.add', { items: [{ productId: 3, count: 2 }] });
    const again = { ...without, toolCalls: [{ ...without.toolCalls[0], fieldNames: { items: 'Продукти', productId: 'Продукт', count: 'Брой' } }] };
    const shop = new Shop([without, again, { message: 'Готово за преглед.', toolCalls: [] }]);
    const { actions } = await shop.engine().chat({ message: 'Добави два броя' });
    expect(actions).toHaveLength(1);
    expect(actions[0].preview?.rows[0].after).toEqual({ Продукти: [{ Продукт: 'Продукт 3 (3)', Брой: 2 }] });
  });

  it('shows both of two inputs the model gave one word', async () => {
    const call = Shop.call('shop.orders.add', { items: [{ productId: 3, count: 2 }] });
    const shop = new Shop([{ ...call, toolCalls: [{ ...call.toolCalls[0], fieldNames: { items: 'Продукти', productId: 'Брой', count: 'Брой' } }] }, { message: 'Готово.', toolCalls: [] }]);
    const { actions } = await shop.engine().chat({ message: 'Добави два броя' });
    expect(actions[0].preview?.rows[0].after).toEqual({ Продукти: [{ 'Брой (productId)': 'Продукт 3 (3)', 'Брой (count)': 2 }] });
  });

  it('shows an input whose word copies the one another input ended up with', async () => {
    const call = Shop.call('shop.orders.add', { items: [{ a: 1, b: 2, c: 3 }] });
    const shop = new Shop([{ ...call, toolCalls: [{ ...call.toolCalls[0], fieldNames: { items: 'Продукти', a: 'Брой', b: 'Брой', c: 'Брой (a)' } }] }, { message: 'Готово.', toolCalls: [] }]);
    const { actions } = await shop.engine().chat({ message: 'Добави' });
    expect(Object.values((actions[0].preview?.rows[0].after as any).Продукти[0])).toEqual([1, 2, 3]);
  });

  it('prepares nothing for a record that is not there', async () => {
    const shop = new Shop([Shop.call('shop.orders.settle', { number: 'A-99' }), { message: 'Няма такава.', toolCalls: [] }, { message: 'Няма такава.', toolCalls: [] }]);
    expect((await shop.engine().chat({ message: 'A-99 е платена' })).actions).toEqual([]);
    expect(JSON.stringify(shop.chat.mock.calls)).toContain('No order A-99.');
  });

  it('refuses an input the tool does not have, and says when it did not go through', async () => {
    const shop = new Shop([Shop.call('shop.orders.settle', { order: 'A-21' }), Shop.call('shop.orders.settle', { number: 'A-21', amount: 3 }), { message: 'Не стана.', toolCalls: [] }, { message: 'Не стана.', toolCalls: [] }]);
    expect((await shop.engine().chat({ message: 'Платена е' })).actions).toEqual([]);
    expect(JSON.stringify(shop.chat.mock.calls)).toContain('There is no argument amount. The arguments are: number, note.');

    shop.settle.mockResolvedValueOnce({ ok: false, error: 'already_paid' });
    const { results } = await shop.engine().executeActions({ actions: [{ type: 'mcp_call', tool: 'shop.orders.settle', input: { number: 'A-21' } } as any], dryRun: false });
    expect(results[0]).toMatchObject({ ok: false, error: 'already_paid' });
  });
});
