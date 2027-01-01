import { RequestContextUtils, SystemConstants, SystemSettingsExposureUtils, TenantMode } from '@fromcode119/core';
import { SystemController } from '@api/controllers/system/system-controller';

/** A `_system_meta` stand-in that records what updateSettings actually wrote. */
class MetaTableStub {
  readonly rows = new Map<string, string>();

  async find(): Promise<Array<{ key: string; value: string }>> {
    return [...this.rows].map(([key, value]) => ({ key, value }));
  }

  async findOne(_table: string, where: { key: string }): Promise<{ key: string; value: string } | null> {
    const value = this.rows.get(where.key);
    return value === undefined ? null : { key: where.key, value };
  }

  async update(_table: string, where: { key: string }, data: { value: string }): Promise<boolean> {
    this.rows.set(where.key, data.value);
    return true;
  }

  async insert(_table: string, data: { key: string; value: string }): Promise<boolean> {
    this.rows.set(data.key, data.value);
    return true;
  }
}

const createController = (meta: MetaTableStub) => {
  const manager: any = {
    hooks: { on: vi.fn(), emit: vi.fn() },
    audit: { logAction: vi.fn() },
    getAdminMetadata: vi.fn().mockResolvedValue({ plugins: [], menu: [] }),
    getRuntimeModules: vi.fn().mockReturnValue({}),
    db: meta,
  };
  const themeManager: any = { getFrontendMetadata: vi.fn().mockResolvedValue({}) };
  return new SystemController(manager, themeManager, { gateFeatures: () => undefined } as any, {} as any);
};

const createRes = () => ({ json: vi.fn(), status: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis() }) as any;

describe('SystemAdminController.updateSettings — measurement_system', () => {
  it('accepts measurement_system and persists it (the Localization save was a 400 without this)', async () => {
    const meta = new MetaTableStub();
    const controller = createController(meta);
    const res = createRes();

    await controller.updateSettings(
      { body: { [SystemConstants.META_KEY.MEASUREMENT_SYSTEM]: 'imperial' }, user: { id: 1 } } as any,
      res,
    );

    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(meta.rows.get(SystemConstants.META_KEY.MEASUREMENT_SYSTEM)).toBe('imperial');
  });

  it('round-trips: what the Localization page saves is what getSettings reads back', async () => {
    const meta = new MetaTableStub();
    const controller = createController(meta);

    await controller.updateSettings(
      {
        body: {
          [SystemConstants.META_KEY.MEASUREMENT_SYSTEM]: 'imperial',
          [SystemConstants.META_KEY.LOCALE_URL_STRATEGY]: 'path',
        },
        user: { id: 1 },
      } as any,
      createRes(),
    );

    const readRes = createRes();
    await controller.getSettings({} as any, readRes);

    expect(readRes.json).toHaveBeenCalledWith(expect.objectContaining({
      [SystemConstants.META_KEY.MEASUREMENT_SYSTEM]: 'imperial',
      [SystemConstants.META_KEY.LOCALE_URL_STRATEGY]: 'path',
    }));
  });

  it('is exposable, so the saved value can reach the admin and plugins that read it', () => {
    expect(SystemSettingsExposureUtils.isExposable(SystemConstants.META_KEY.MEASUREMENT_SYSTEM)).toBe(true);
  });

  it('accepts audit_db_write_excluded_tables — the Security screen\'s audit-exclusion control must save', async () => {
    const meta = new MetaTableStub();
    const controller = createController(meta);
    const res = createRes();

    await controller.updateSettings(
      { body: { [SystemConstants.META_KEY.AUDIT_DB_WRITE_EXCLUDED_TABLES]: 'fcp_vane_events' }, user: { id: 1 } } as any,
      res,
    );

    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(meta.rows.get(SystemConstants.META_KEY.AUDIT_DB_WRITE_EXCLUDED_TABLES)).toBe('fcp_vane_events');
    expect(SystemSettingsExposureUtils.isExposable(SystemConstants.META_KEY.AUDIT_DB_WRITE_EXCLUDED_TABLES)).toBe(true);
  });

  it('still rejects a key no control produces', async () => {
    const controller = createController(new MetaTableStub());
    const res = createRes();

    await controller.updateSettings({ body: { 'user:1:totp_secret': 'x' }, user: { id: 1 } } as any, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe('SystemAdminController.updateSettings — platform keys on a multi-site platform', () => {
  afterEach(() => TenantMode.reset());

  it('refuses a platform-only key from a site admin instead of writing a row nothing reads', async () => {
    TenantMode.configure({ tenantCount: 2, dialect: 'postgres', isolationSupported: true });
    const meta = new MetaTableStub();
    const res = createRes();
    // No `users` row answers for this account, so it is not the platform admin.
    await createController(meta).updateSettings({ body: { ssr_render_memory_mb: '999' }, user: { id: 247 } } as any, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json.mock.calls[0][0]).toMatchObject({ error: 'platform_admin_required', keys: ['ssr_render_memory_mb'] });
    expect(meta.rows.has('ssr_render_memory_mb')).toBe(false);
  });

  it('still lets a site admin write a per-site key, with a site selected', async () => {
    TenantMode.configure({ tenantCount: 2, dialect: 'postgres', isolationSupported: true });
    const meta = new MetaTableStub();
    const res = createRes();
    // INSIDE a tenant scope, which is the only way a real request writes a per-site key: the row
    // belongs to the selected site. Without one there is no row to write and the save is refused.
    await RequestContextUtils.storage.run({ tenantId: 'site-a' }, async () => {
      await createController(meta).updateSettings({ body: { measurement_system: 'imperial' }, user: { id: 247 } } as any, res);
    });
    expect(res.status).not.toHaveBeenCalledWith(403);
    expect(meta.rows.get('measurement_system')).toBe('imperial');
  });

  it('refuses a per-site key when NO site is selected, instead of letting the database refuse it', async () => {
    TenantMode.configure({ tenantCount: 2, dialect: 'postgres', isolationSupported: true });
    const meta = new MetaTableStub();
    const res = createRes();

    await createController(meta).updateSettings({ body: { measurement_system: 'imperial' }, user: { id: 247 } } as any, res);

    // A tenant-less row for a per-site key is one the `_system_meta` policy rejects: the save 500'd
    // naming no key and logging nothing. Now it says which key and what to do.
    expect(res.status).toHaveBeenCalledWith(400);
    expect(meta.rows.get('measurement_system')).toBeUndefined();
  });
});
