import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminRuntimeContext } from '@/components/view/admin-runtime-context.client';
import { AuthUtils } from '@/lib/auth-utils';

vi.mock('@/lib/api', () => ({
  AdminApi: { get: vi.fn().mockResolvedValue({ initialized: true }), post: vi.fn(), put: vi.fn() },
}));
vi.mock('@/lib/tenants/host-info-client', () => ({
  HostInfoClient: { workspace: () => Promise.resolve(null), platformName: () => Promise.resolve(''), signIn: () => Promise.resolve('') },
}));

import { LoginPage } from '@/app/login/page.client';

const EXPIRED = Promise.resolve({ reason: 'session_expired' });
const renderLogin = () => render(
  <AdminRuntimeContext.context.Provider
    value={{ activeAppearanceId: '', plugins: { collections: [] }, notify: { addNotification: vi.fn(), notify: vi.fn() }, globalSettings: {}, collections: [], auth: { user: null } } as any}
  >
    <LoginPage searchParams={EXPIRED} />
  </AdminRuntimeContext.context.Provider>,
);
const ready = () => waitFor(() => expect(document.querySelector('form')).not.toBeNull());

/** Signing in can switch the console's language, which mounts the sign-in page a second time. */
describe('the sign-in page after an expired session', () => {
  const purge = vi.spyOn(AuthUtils, 'purgeAuth').mockImplementation(() => undefined);
  beforeEach(() => purge.mockClear());

  it('clears the old session once, not the one made since', async () => {
    window.history.replaceState(null, '', '/login?reason=session_expired&next=%2Fmedia');
    const first = renderLogin();
    await ready();
    expect(purge).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('?next=%2Fmedia');

    first.unmount();
    renderLogin();
    await ready();
    expect(purge).toHaveBeenCalledTimes(1);
  });
});
