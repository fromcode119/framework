import { renderHook, act, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { AdminApi } from '@/lib/api';
import { PluginDetailPageController } from '@/app/plugins/[slug]/plugin-detail-page-controller';
import { PluginDetailPageService } from '@/app/plugins/[slug]/plugin-detail-page-service';

/**
 * A version that asks for something new is refused until somebody approves it. That refusal is a failed
 * install, not an error to report: the approval dialog opens instead.
 */
const router = { push: vi.fn(), replace: vi.fn() };
const notify = vi.fn();

vi.mock('@/lib/api', () => ({
  AdminApi: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), getURL: vi.fn((path: string) => path), getBaseUrl: vi.fn().mockReturnValue('') },
}));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/plugins/courier', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/view/use-notification.client', () => ({ NotificationHooks: { useNotify: () => ({ notify }) } }));
vi.mock('@/components/view/use-auth.client', () => ({ AuthHooks: { useAuth: () => ({ user: null }) } }));
vi.mock('@/components/view/use-theme.client', () => ({ ThemeHooks: { useTheme: () => ({ theme: 'light' }) } }));
vi.mock('@fromcode119/react', async (original) => ({
  ...(await original<object>()),
  ContextHooks: { usePlugins: () => ({ triggerRefresh: vi.fn(), refreshVersion: 0 }) },
}));
vi.mock('@/app/services/plugin-asset-loader-service', () => ({ PluginAssetLoaderService: class {} }));

const plugin = { manifest: { slug: 'courier', name: 'Courier', version: '1.0.0', capabilities: [] }, state: 'active' };

describe('updating a plugin whose new version needs approval', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(PluginDetailPageService, 'fetchPlugin').mockResolvedValue(plugin as never);
    vi.spyOn(PluginDetailPageService, 'updatePlugin').mockRejectedValue(new Error('Plugin "courier" needs approval'));
  });

  const update = async (requiresApproval: boolean) => {
    vi.mocked(AdminApi.get).mockImplementation(async (path: string) => (String(path).includes('consent') ? { slug: 'courier', requiresApproval } : {}));
    const { result } = renderHook(() => PluginDetailPageController.useModel('courier'));
    await waitFor(() => expect(result.current.plugin).toBeTruthy());
    await act(async () => { await result.current.handleUpdate(); });
    return result;
  };

  it('opens the approval dialog instead of reporting a failure', async () => {
    const result = await update(true);
    expect(result.current.consentSlugs).toEqual(['courier']);
    expect(notify).not.toHaveBeenCalled();
  });

  it('still reports a failure that no approval would fix', async () => {
    const result = await update(false);
    expect(result.current.consentSlugs).toEqual([]);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
