import { describe, expect, it, vi } from 'vitest';
import { SystemSettingsAccess } from '@api/controllers/system/system-settings-access';

/** Code acting for a person saves settings through the page's own handler, so nothing that handler checks is skipped. */
describe('settings reached by code that acts for a person', () => {
  const req: any = { user: { id: 7 }, headers: { host: 'a.test' }, body: { message: 'hello' } };

  const holds = (allowed: boolean): any => ({ holdsPermission: vi.fn().mockResolvedValue(allowed) });

  it('writes through the settings handler as that person, with only the values given', async () => {
    const updateSettings = vi.fn(async (_req: any, res: any) => res.json({ success: true }));
    await new SystemSettingsAccess({ getSettings: vi.fn(), updateSettings } as any, holds(true)).write(req, { site_name: 'Shop' });
    const asked = updateSettings.mock.calls[0][0];
    expect([asked.user, asked.headers, asked.body]).toEqual([req.user, req.headers, { site_name: 'Shop' }]);
    expect(req.body).toEqual({ message: 'hello' });
  });

  it('throws the words of a refusal', async () => {
    const updateSettings = vi.fn(async (_req: any, res: any) => res.status(403).json({ error: 'kind_locks_appearance', message: 'The console is locked.' }));
    await expect(new SystemSettingsAccess({ getSettings: vi.fn(), updateSettings } as any, holds(true)).write(req, { admin_appearance: 'x' })).rejects.toThrow('The console is locked.');
  });

  it('asks for the permission the settings page asks for', async () => {
    const controller = { getSettings: vi.fn(), updateSettings: vi.fn() } as any;
    const access = new SystemSettingsAccess(controller, holds(false));
    await expect(access.read(req)).rejects.toThrow('may not open');
    await expect(access.write(req, { site_name: 'x' })).rejects.toThrow('may not open');
    expect(controller.getSettings).not.toHaveBeenCalled();
    expect(controller.updateSettings).not.toHaveBeenCalled();
  });
});
