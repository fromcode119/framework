import { ConsoleScreen } from '@ai/admin-assistant-runtime/helpers/console-screen';
import { AssistantActionType } from '@ai/admin-assistant-runtime/enums/assistant-action-type.enum';
import { AssistantChangeDecision } from '@ai/admin-assistant-runtime/enums/assistant-change-decision.enum';
import { AssistantChangeState } from '@ai/admin-assistant-runtime/enums/assistant-change-state.enum';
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
