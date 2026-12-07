import { afterEach, describe, expect, it, vi } from 'vitest';
import { IntegrationProfileService } from '@core/integrations/integration-profile-service';
import { SiteContentRevision } from '@core/tenant/site-content-revision';
import { RequestContextUtils } from '@core/context/request-context';

/**
 * The sign-in page lists the site's sign-in providers, and the storefront keeps rendered pages until the
 * site's content revision moves. An integration save did not move it, so switching a provider off left
 * its button on the cached sign-in page.
 */
describe('an integration save', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  const db = { findOne: vi.fn(async () => null), insert: vi.fn(async () => undefined), update: vi.fn(async () => undefined) };
  const service = () => new IntegrationProfileService(db, { info: () => undefined } as any, new Map());
  const entry = { key: 'integration_sso_providers', value: '{"providers":[]}' };

  it('moves the content revision of the site it was saved for', async () => {
    vi.spyOn(RequestContextUtils, 'getTenantId').mockReturnValue('site-a' as any);
    const bump = vi.spyOn(SiteContentRevision, 'bump');
    await service().upsertMeta(entry);
    expect(bump).toHaveBeenCalledWith('site-a');
  });

  it('moves every site when the platform row changed, whether it was created or updated', async () => {
    vi.spyOn(RequestContextUtils, 'getTenantId').mockReturnValue(null as any);
    const bump = vi.spyOn(SiteContentRevision, 'bump');
    await service().upsertMeta(entry);
    db.findOne.mockResolvedValueOnce({ key: entry.key } as any);
    await service().upsertMeta(entry);
    expect(bump).toHaveBeenNthCalledWith(1, null);
    expect(bump).toHaveBeenNthCalledWith(2, null);
  });
});
