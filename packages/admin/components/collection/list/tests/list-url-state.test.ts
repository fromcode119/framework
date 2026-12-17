import { describe, expect, it } from 'vitest';
import { ListUrlState } from '@/components/collection/list/list-url-state';

describe('ListUrlState', () => {
  const narrowed = {
    page: 3, search: 'ivan', statusFilter: 'paid', showArchived: true,
    fieldFilters: { paymentMethod: 'card', source: 'all' },
  };

  it('reads back everything it wrote, so Back returns to the same list', () => {
    const query = ListUrlState.write(new URLSearchParams('view=open'), narrowed);
    const params = new URLSearchParams(query);
    expect(params.get('view')).toBe('open');
    expect(ListUrlState.read(params)).toEqual({ ...narrowed, fieldFilters: { paymentMethod: 'card' } });
  });

  it('leaves no parameters behind once the filters are cleared', () => {
    const current = new URLSearchParams(ListUrlState.write(new URLSearchParams(), narrowed));
    const cleared = { page: 1, search: '', statusFilter: 'all', showArchived: false, fieldFilters: { paymentMethod: 'all' } };
    expect(ListUrlState.write(current, cleared)).toBe('');
  });
});
