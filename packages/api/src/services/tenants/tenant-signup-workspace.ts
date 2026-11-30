import type { IDatabaseManager } from '@fromcode119/database';
import { CoercionUtils, SystemConstants, TenantIdentity, TenantKindPresets } from '@fromcode119/core';
import type { TenantKindPreset } from '@fromcode119/core';

/**
 * Whether sign-up on a SITE also creates the new account its own workspace — and from which preset,
 * under which domain.
 *
 * Two site-scoped settings, read and written here on the site's own scope (`withTenant`), the same way
 * the site's appearance is: a tenant-bound request may read them, but only the platform writes them,
 * from the site's record, because what they switch on creates tenants on the platform.
 */
export class TenantSignupWorkspace {
  static readonly PRESET_KEY = SystemConstants.META_KEY.SIGNUP_WORKSPACE_PRESET;
  static readonly DOMAIN_KEY = SystemConstants.META_KEY.SIGNUP_WORKSPACE_DOMAIN;

  constructor(readonly preset: string, readonly domain: string) {}

  static none(): TenantSignupWorkspace {
    return new TenantSignupWorkspace('', '');
  }

  /** On only when BOTH are set: a preset with nowhere to address its workspaces creates nothing. */
  get enabled(): boolean {
    return Boolean(this.preset && this.domain);
  }

  /**
   * The operator's choice, validated: the preset must be one an installed appearance offers, the domain
   * a bare hostname. Both blank turns it off. One without the other is refused rather than stored as a
   * half-setting that silently does nothing.
   */
  static parse(value: unknown, presets: readonly TenantKindPreset[]): TenantSignupWorkspace {
    const input = CoercionUtils.toObject(value);
    const preset = CoercionUtils.toKey(input.preset);
    const domainRaw = CoercionUtils.toKey(input.domain);
    if (!preset && !domainRaw) return TenantSignupWorkspace.none();
    if (!preset) throw new Error('Choose the workspace preset sign-ups get, or clear the domain too.');
    if (!domainRaw) throw new Error('Enter the domain the sign-up workspaces are addressed under, or clear the preset too.');
    if (!TenantKindPresets.find(presets, preset)) throw new Error(`Unknown workspace preset "${preset}".`);
    return new TenantSignupWorkspace(preset, TenantIdentity.host(domainRaw, 'sign-up workspace domain'));
  }

  static async read(db: IDatabaseManager, tenantId: string): Promise<TenantSignupWorkspace> {
    const rows = await db.withTenant(tenantId, () => Promise.all([
      db.findOne(SystemConstants.TABLE.META, { key: TenantSignupWorkspace.PRESET_KEY }).catch(() => null),
      db.findOne(SystemConstants.TABLE.META, { key: TenantSignupWorkspace.DOMAIN_KEY }).catch(() => null),
    ]));
    return new TenantSignupWorkspace(
      CoercionUtils.toString((rows[0] as any)?.value).trim(),
      CoercionUtils.toString((rows[1] as any)?.value).trim(),
    );
  }

  async write(db: IDatabaseManager, tenantId: string): Promise<void> {
    await db.withTenant(tenantId, async () => {
      for (const [key, value] of [[TenantSignupWorkspace.PRESET_KEY, this.preset], [TenantSignupWorkspace.DOMAIN_KEY, this.domain]]) {
        const existing = await db.findOne(SystemConstants.TABLE.META, { key });
        if (existing) await db.update(SystemConstants.TABLE.META, { key }, { value, updated_at: new Date() });
        else await db.insert(SystemConstants.TABLE.META, { key, value, updated_at: new Date() });
      }
    });
  }

  toJSON(): Record<string, string> {
    return { preset: this.preset, domain: this.domain };
  }
}
