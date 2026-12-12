import { describe, expect, it } from 'vitest';
import { AdminPageKeys } from '@/lib/appearance/admin-page-keys';

describe('AdminPageKeys', () => {
  it('exposes stable string keys for overridable admin pages', () => {
    expect(AdminPageKeys.DASHBOARD).toBe('dashboard');
    expect(AdminPageKeys.COLLECTION_LIST).toBe('collection-list');
    expect(AdminPageKeys.COLLECTION_EDIT).toBe('collection-edit');
    expect(AdminPageKeys.SETTINGS).toBe('settings');
    // A FRAME, not the login page — see the key's own note and appearance-login-frame.test.tsx.
    expect(AdminPageKeys.LOGIN_FRAME).toBe('login-frame');
    expect(AdminPageKeys.PASSWORD_RECOVERY_FRAME).toBe('password-recovery-frame');
  });
});
