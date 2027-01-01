import { IDatabaseManager } from '@fromcode119/database';
import { CoercionUtils, SystemConstants, TenantHostRole, TenantIdentity, TenantKindPresets } from '@fromcode119/core';
import { TenantKindPreset } from '@fromcode119/core';
import { ReadyPromise } from '@api/services/tenants/ready-promise';

/**
 * Whether sign-up on a SITE also creates the new account its own workspace — and from which preset,
 * under which domain, if any. With no domain the workspace gets no address of its own and is opened only
 * in the site's console for its customers, which the site must then have.
 *
 * Two site-scoped settings, read and written here on the site's own scope (`withTenant`), the same way
 * the site's appearance is: a tenant-bound request may read them, but only the platform writes them,
 * from the site's record, because what they switch on creates tenants on the platform.
 */
export class TenantSignupWorkspace {
  static readonly PRESET_KEY = SystemConstants.META_KEY.SIGNUP_WORKSPACE_PRESET;
  static readonly DOMAIN_KEY = SystemConstants.META_KEY.SIGNUP_WORKSPACE_DOMAIN;
  static readonly HELD_KEY = SystemConstants.META_KEY.SIGNUP_WORKSPACE_HELD;
  static readonly CLOSES_KEY = SystemConstants.META_KEY.SIGNUP_WORKSPACE_CLOSES;
  static readonly ARCHIVE_DAYS_KEY = SystemConstants.META_KEY.SIGNUP_WORKSPACE_ARCHIVE_DAYS;
  static readonly HOURS_KEY = SystemConstants.META_KEY.SIGNUP_WORKSPACE_READY_HOURS;
  static readonly DAYS_OFF_KEY = SystemConstants.META_KEY.SIGNUP_WORKSPACE_DAYS_OFF;

  constructor(readonly preset: string, readonly domain: string, readonly held: boolean = false, readonly readyHours: number = 0, readonly closes: boolean = false, readonly daysOff: readonly string[] = [], private readonly timeZone: string = '', readonly archiveDays: number = 0) {}

  static none(): TenantSignupWorkspace {
    return new TenantSignupWorkspace('', '');
  }

  /** On when a preset is chosen. The domain is optional: without one the workspaces have no address of their own. */
  get enabled(): boolean {
    return Boolean(this.preset);
  }

  /** Workspaces opened only in the site's console for its customers: no address of their own. */
  get withoutOwnHost(): boolean {
    return this.enabled && !this.domain;
  }

  /**
   * The operator's choice, validated: the preset must be one an installed appearance offers, the domain,
   * when given, a bare hostname. Both blank turns it off; a domain with no preset is refused rather than
   * stored as a half-setting that silently does nothing. A preset that sells sites needs the domain too.
   * Whether a preset without a domain has a console
   * to be opened in is the site's to answer, so `TenantAdminService` checks it against the site's hosts.
   */
  static parse(value: unknown, presets: readonly TenantKindPreset[]): TenantSignupWorkspace {
    const input = CoercionUtils.toObject(value);
    const preset = CoercionUtils.toKey(input.preset);
    const domainRaw = CoercionUtils.toKey(input.domain);
    if (!preset && !domainRaw) return TenantSignupWorkspace.none();
    if (!preset) throw new Error('Choose the workspace preset sign-ups get, or clear the domain too.');
    const chosen = TenantKindPresets.find(presets, preset);
    if (!chosen) throw new Error(`Unknown workspace preset "${preset}".`);
    // A sold site is reached on a public address of its own, which the domain gives it; without one it would have no host at all.
    if (chosen.kind.isSite && !domainRaw) throw new Error(`The "${preset}" preset sells each customer a site, so it needs a domain for their addresses.`);
    // Only a sold SITE has something to look at before it is ready.
    const held = chosen.kind.isSite && CoercionUtils.toBoolean(input.held);
    const closes = CoercionUtils.toBoolean(input.closes, false);
    return new TenantSignupWorkspace(preset, domainRaw ? TenantIdentity.host(domainRaw, 'sign-up workspace domain') : '', held, held ? TenantSignupWorkspace.hours(input.readyHours) : 0, closes, held ? ReadyPromise.dates(input.daysOff) : [], '', closes ? TenantSignupWorkspace.days(input.archiveDays) : 0);
  }

  /**
   * Refuses a site whose sign-up workspaces would have nowhere to be opened: no address of their own
   * (no domain) and no console for the site's customers on any of its hosts. Checked against the site
   * as the same save leaves it (`shared`: the console its circle lends it), so taking the console away while it is needed is refused too.
   */
  assertOpenableOn(site: TenantIdentity, shared = ''): void {
    if (!this.withoutOwnHost) return;
    const console = site.hostAliases.some((host) => site.hostRoles[host] === TenantHostRole.CUSTOMER_CONSOLE.value);
    if (!console && !shared) {
      throw new Error('Sign-up workspaces with no domain are opened in this site\'s console for its customers, and the site has none: give one of its hosts that role, or enter a domain.');
    }
  }

  static async read(db: IDatabaseManager, tenantId: string): Promise<TenantSignupWorkspace> {
    const keys = [TenantSignupWorkspace.PRESET_KEY, TenantSignupWorkspace.DOMAIN_KEY, TenantSignupWorkspace.HELD_KEY, TenantSignupWorkspace.HOURS_KEY,
      TenantSignupWorkspace.CLOSES_KEY, TenantSignupWorkspace.DAYS_OFF_KEY, TenantSignupWorkspace.ARCHIVE_DAYS_KEY, SystemConstants.META_KEY.TIMEZONE];
    const rows: any[] = await db.withTenant(tenantId, () => db.find(SystemConstants.TABLE.META, { where: { key: { in: keys } } }).catch(() => []));
    const value = (key: string): string => CoercionUtils.toString((rows ?? []).find((row) => row?.key === key)?.value).trim();
    return new TenantSignupWorkspace(
      value(TenantSignupWorkspace.PRESET_KEY),
      value(TenantSignupWorkspace.DOMAIN_KEY),
      value(TenantSignupWorkspace.HELD_KEY) === 'true',
      TenantSignupWorkspace.hours(value(TenantSignupWorkspace.HOURS_KEY)),
      value(TenantSignupWorkspace.CLOSES_KEY) === 'true',
      ReadyPromise.dates(value(TenantSignupWorkspace.DAYS_OFF_KEY)),
      value(SystemConstants.META_KEY.TIMEZONE),
      TenantSignupWorkspace.days(value(TenantSignupWorkspace.ARCHIVE_DAYS_KEY)),
    );
  }

  async write(db: IDatabaseManager, tenantId: string): Promise<void> {
    await db.withTenant(tenantId, async () => {
      for (const [key, value] of [[TenantSignupWorkspace.PRESET_KEY, this.preset], [TenantSignupWorkspace.DOMAIN_KEY, this.domain], [TenantSignupWorkspace.HELD_KEY, String(this.held)], [TenantSignupWorkspace.HOURS_KEY, this.readyHours ? String(this.readyHours) : ''], [TenantSignupWorkspace.CLOSES_KEY, String(this.closes)], [TenantSignupWorkspace.DAYS_OFF_KEY, this.daysOff.join(',')], [TenantSignupWorkspace.ARCHIVE_DAYS_KEY, this.archiveDays ? String(this.archiveDays) : '']]) {
        const existing = await db.findOne(SystemConstants.TABLE.META, { key });
        if (existing) await db.update(SystemConstants.TABLE.META, { key }, { value, updated_at: new Date() });
        else await db.insert(SystemConstants.TABLE.META, { key, value, updated_at: new Date() });
      }
    });
  }

  /** When a site sold now is promised for; '' when the site promises no time. */
  get readyAt(): string {
    return new ReadyPromise(this.readyHours, this.daysOff, this.timeZone).from(Date.now());
  }

  private static hours(value: unknown): number {
    return Math.min(Math.max(Math.round(CoercionUtils.toNumber(value, 0)), 0), 8760);
  }

  private static days(value: unknown): number {
    return Math.min(Math.max(Math.round(CoercionUtils.toNumber(value, 0)), 0), 3650);
  }

  toJSON(): { preset: string; domain: string; held: boolean; readyHours: number; closes: boolean; daysOff: readonly string[]; archiveDays: number } {
    return { preset: this.preset, domain: this.domain, held: this.held, readyHours: this.readyHours, closes: this.closes, daysOff: this.daysOff, archiveDays: this.archiveDays };
  }
}
