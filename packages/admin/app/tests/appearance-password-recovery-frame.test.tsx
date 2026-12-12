import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminRuntimeContext } from '@/components/view/admin-runtime-context.client';
import { AdminPageKeys } from '@/lib/appearance/admin-page-keys';
import { AdminPageRegistry } from '@/lib/appearance/admin-page-registry';
import { AdminApi } from '@/lib/api';

/**
 * A workspace appearance draws the forgot-password and reset-password screens too, so a customer who
 * signed in on its own design does not land on the framework's screen one click later. The requests
 * stay the framework page's own.
 */
vi.mock('@/lib/api', () => ({
  AdminApi: { get: vi.fn(), post: vi.fn().mockResolvedValue({ message: 'sent' }), put: vi.fn() },
}));

let workspace: { id: string; slug: string; name: string; appearance: string } | null = null;
vi.mock('@/lib/tenants/host-info-client', () => ({
  HostInfoClient: { workspace: () => Promise.resolve(workspace), platformName: () => Promise.resolve('') },
}));

import { ForgotPasswordPage } from '@/app/forgot-password/page.client';
import { ResetPasswordPage } from '@/app/reset-password/page.client';

let propsSeen: Record<string, any> = {};
const CustomRecovery = (props: any) => {
  propsSeen = props;
  return <div data-testid="custom-recovery">{props.recovery.isReset ? 'RESET' : 'FORGOT'}</div>;
};

const renderPage = (Page: any) => render(
  <AdminRuntimeContext.context.Provider
    value={{ activeAppearanceId: 'chi', plugins: { collections: [] }, notify: { addNotification: vi.fn(), notify: vi.fn() }, globalSettings: {}, collections: [], auth: { user: null } } as any}
  >
    <Page />
  </AdminRuntimeContext.context.Provider>,
);

describe('appearance-owned password recovery', () => {
  beforeEach(() => {
    propsSeen = {};
    workspace = { id: 'chi-app', slug: 'chi-app', name: 'chi-app', appearance: 'chi' };
    AdminPageRegistry.shared.registerForAppearance('chi', AdminPageKeys.PASSWORD_RECOVERY_FRAME, CustomRecovery as any);
    vi.mocked(AdminApi.post).mockClear();
  });

  it('lets the appearance draw the forgot-password screen', async () => {
    renderPage(ForgotPasswordPage);
    await waitFor(() => expect(screen.queryByText('FORGOT')).not.toBeNull());
    expect(document.querySelector('.fc-login__form')).toBeNull();
    expect(Object.keys(propsSeen)).toEqual(['recovery']);
    expect(propsSeen.recovery.workspace).toBe('chi-app');
  });

  it('lets the appearance draw the reset-password screen', async () => {
    renderPage(ResetPasswordPage);
    await waitFor(() => expect(screen.queryByText('RESET')).not.toBeNull());
  });

  it('keeps the request with the framework page', async () => {
    renderPage(ForgotPasswordPage);
    await waitFor(() => expect(propsSeen.recovery).toBeDefined());
    propsSeen.recovery.setEmail('maria@example.com');
    await waitFor(() => expect(propsSeen.recovery.email).toBe('maria@example.com'));
    propsSeen.recovery.submit();
    await waitFor(() => expect(AdminApi.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(AdminApi.post).mock.calls[0][1]).toMatchObject({ email: 'maria@example.com' });
    await waitFor(() => expect(propsSeen.recovery.message).toBe('sent'));
  });

  it('refuses a short password before anything is sent', async () => {
    renderPage(ResetPasswordPage);
    await waitFor(() => expect(propsSeen.recovery).toBeDefined());
    propsSeen.recovery.setResetCode('abc');
    propsSeen.recovery.setNewPassword('short');
    propsSeen.recovery.setConfirmPassword('short');
    await waitFor(() => expect(propsSeen.recovery.newPassword).toBe('short'));
    propsSeen.recovery.submit();
    await waitFor(() => expect(propsSeen.recovery.error).not.toBe(''));
    expect(AdminApi.post).not.toHaveBeenCalled();
  });

  it('draws the framework screen where no appearance claims it', async () => {
    workspace = null;
    renderPage(ForgotPasswordPage);
    await waitFor(() => expect(document.querySelector('.fc-login__form')).not.toBeNull());
    expect(screen.queryByTestId('custom-recovery')).toBeNull();
  });
});
