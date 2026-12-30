import { vi } from 'vitest';
import { PluginTenantAccess } from '@fromcode119/core';
import { ConsoleScreen } from '@ai/admin-assistant-runtime/helpers/console-screen';
import { AssistantActionType } from '@ai/admin-assistant-runtime/enums/assistant-action-type.enum';
import { AssistantChangeDecision } from '@ai/admin-assistant-runtime/enums/assistant-change-decision.enum';
import { AssistantChangeState } from '@ai/admin-assistant-runtime/enums/assistant-change-state.enum';
import { AssistantCatalogService } from '@ai/api/forge/catalog-service';
import { ChangeGroup } from '@ai/chat/change-group';
import { AssistantChangePart } from '@ai/api/helpers/assistant-change-part';

const find = (slug: string) => ({ slug, shortSlug: 'orders', label: 'Orders', pluginSlug: 'shop' });

describe('the screen an answer is about', () => {
  it('is the record when one was read, and the list when many were', () => {
    expect(ConsoleScreen.of('content.resolve', {}, { collectionSlug: 'shop_orders', item: { id: 7 } }, find)?.path).toBe('/shop/orders/7');
    expect(ConsoleScreen.of('content.list', {}, { collectionSlug: 'shop_orders', docs: [] }, find)?.path).toBe('/shop/orders');
    const match = (recordId: number) => ({ collectionSlug: 'shop_orders', recordId });
    expect(ConsoleScreen.of('content.search_text', {}, { matches: [match(3), match(3)] }, find)?.id).toBe(3);
    expect(ConsoleScreen.of('content.search_text', {}, { matches: [match(3), match(4)] }, find)?.path).toBe('/shop/orders');
  });

  it('is the page a setting is on', () => {
    const page = (key: string) => ConsoleScreen.of('settings.set', { key }, {}, find)?.path;
    expect([page('platform_name'), page('country'), page('two_factor_enabled'), page('site_name')]).toEqual(['/settings/general', '/settings/localization', '/settings/security', undefined]);
  });

  it('is the extension\'s own record when another keeps records of the same kind', () => {
    const kept = [{ slug: 'club_orders', shortSlug: 'orders', label: 'Orders', pluginSlug: 'club' }, { slug: 'shop_orders', shortSlug: 'orders', label: 'Orders', pluginSlug: 'shop' }];
    const catalog = new AssistantCatalogService({ getCollections: () => kept, getPlugins: () => [{ manifest: { slug: 'club' } }, { manifest: { slug: 'shop' } }] } as any, {} as any, {} as any, String);
    const path = (tool: string) => ConsoleScreen.of(tool, {}, { id: 7 }, (slug, owner) => catalog.findCollectionBySlug(slug, owner))?.path;
    expect([path('shop.orders.get'), path('club.orders.get'), path('other.orders.get')]).toEqual(['/shop/orders/7', '/club/orders/7', undefined]);
  });

  it('never comes from an extension the site does not run', () => {
    const kept = [{ slug: 'club_orders', shortSlug: 'orders', pluginSlug: 'club' }, { slug: 'shop_orders', shortSlug: 'orders', pluginSlug: 'shop' }, { slug: 'pages', pluginSlug: 'system' }];
    const seen = vi.spyOn(PluginTenantAccess, 'isVisibleForCurrentTenant').mockImplementation((plugin) => plugin.manifest?.slug === 'shop');
    const catalog = new AssistantCatalogService({ getCollections: () => kept, getPlugins: () => [{ manifest: { slug: 'club' } }, { manifest: { slug: 'shop' } }] } as any, {} as any, {} as any, String);
    expect(catalog.findCollectionBySlug('orders')?.slug).toBe('shop_orders');
    expect(catalog.getCollectionsContext().map((entry) => entry.slug)).toEqual(['shop_orders', 'pages']);
    seen.mockRestore();
  });

  it('is nothing for a tool with no screen of its own', () => {
    expect(ConsoleScreen.of('web.search', {}, {}, find)).toBeUndefined();
  });
});

describe('a change with some of its values left out', () => {
  const change: any = { id: 'a', action: {
    type: AssistantActionType.MCP_CALL, tool: 'content.update', input: { id: 7, data: { title: 'Б', price: 5 } },
    preview: { title: '', rows: [{ field: 'title', label: '', before: 'А', after: 'Б' }, { field: 'price', label: '', before: 4, after: 5 }] },
  } };

  it('writes only what was kept, and says what was not', () => {
    const { action } = AssistantChangePart.of(change, AssistantChangeDecision.SAVE, ['price']);
    expect(action.input).toEqual({ id: 7, data: { price: 5 } });
    expect(action.preview?.leftOut?.map((row) => row.field)).toEqual(['title']);
  });

  it('keeps every value under the number it had', () => {
    const saved = AssistantChangePart.of(change, AssistantChangeDecision.SAVE, ['price']);
    const places = new ChangeGroup([{ ...saved, state: AssistantChangeState.SAVED } as any]).places;
    expect(places.map(({ number, row, leftOut }) => [number, row.field, leftOut])).toEqual([[1, 'title', true], [2, 'price', false]]);
  });

  it('cannot be made to write anything that was not proposed', () => {
    expect(AssistantChangePart.of(change, AssistantChangeDecision.SAVE, ['role'])).toBe(change);
  });
});

describe('something done to a record', () => {
  it('is never looked for as a value on a page of the site', () => {
    const row = { field: 'shop.orders.addNote', label: 'Бележка', before: null, after: { Бележка: 'Проба' }, operation: true };
    const group = (target?: any) => new ChangeGroup([{ id: 'a', state: AssistantChangeState.WAITING, action: { preview: { title: '', rows: [row], target } } } as any]);
    expect(group().subject('k')).toBeNull();
    expect(group({ path: '/shop/orders/7' }).subject('k')).toMatchObject({ screen: { path: '/shop/orders/7' }, places: [] });
  });
});
