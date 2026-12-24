import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountRemoval } from '@core/plugin/services/people/account-removal';
import { PersonalDataErasureService } from '@core/plugin/services/people/personal-data-erasure-service';
import { RequestContextUtils } from '@core/context/request-context';

const makeDb = (sites: string[]) => ({
  findOne: async () => ({ id: 7, email: 'ana@example.invalid' }),
  find: async () => sites.map((tenant_id) => ({ tenant_id })),
  withTenant: async (_id: string, fn: () => Promise<unknown>) => fn(),
  delete: async () => true,
  withPlatformAdmin: async (fn: () => Promise<unknown>) => fn(),
});

describe('AccountRemoval', () => {
  afterEach(() => vi.restoreAllMocks());

  it('erases the account inside every site that holds it', async () => {
    const seen: (string | undefined)[] = [];
    vi.spyOn(PersonalDataErasureService.prototype, 'eraseAll').mockImplementation(async () => {
      seen.push(RequestContextUtils.getTenantId());
      return {};
    });

    await new AccountRemoval(makeDb(['a', 'b'])).erase(7);

    expect(seen).toEqual(['a', 'b']);
  });

  it('refuses, naming the dataset, when part of the data could not be erased', async () => {
    vi.spyOn(PersonalDataErasureService.prototype, 'eraseAll')
      .mockResolvedValue({ 'notes:rows': { error: 'not reachable' } } as never);

    await expect(new AccountRemoval(makeDb(['a'])).erase(7))
      .rejects.toMatchObject({ statusCode: 409, failed: ['notes:rows: not reachable'] });
  });
});
