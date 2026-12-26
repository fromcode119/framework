import { randomUUID } from 'crypto';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { SystemConstants } from '@core/constants/system.constants';
import { CircleAdminService } from '@core/tenant/circles/circle-admin-service';
import { SiteCircle } from '@core/tenant/circles/site-circle';
import { AccountScope } from '@core/tenant/accounts/account-scope';
import { AccountScopePlan } from '@core/tenant/accounts/account-scope-plan';
import { AccountScopeStore } from '@core/tenant/accounts/account-scope-store';
import { SiteCircleError } from '@core/tenant/circles/site-circle-error';
import { CircleSessionService } from '@core/tenant/circles/sign-in/circle-session-service';
import { CircleSignInSettings } from '@core/tenant/circles/sign-in/circle-sign-in-settings';
import { TenantRegistryService } from '@core/tenant/provisioning/tenant-registry-service';
import { TenantRecord } from '@core/tenant/tenant-record';

/**
 * The writer of circles. A site is in one circle or in none; moving it is two explicit steps
 * (take it out of one, add it to the other), so a save never empties another circle unasked.
 */
export class SiteCircleService {
  static readonly NAME_LIMIT = 80;

  constructor(
    private readonly db: any,
    private readonly tenants: TenantRegistryService,
    private readonly accounts: AccountScopeStore = new AccountScopeStore(db),
    readonly admins: CircleAdminService = new CircleAdminService(db, tenants),
    private readonly sessions: CircleSessionService = new CircleSessionService(db),
  ) {}

  async list(): Promise<SiteCircle[]> {
    const rows: Array<Record<string, unknown>> = await this.db.find(SystemConstants.TABLE.SITE_CIRCLES, { orderBy: { name: 'asc' } });
    const sites = await this.tenants.list();
    return (rows ?? []).map((row) => {
      const id = CoercionUtils.toString(row.id);
      const siteIds = sites.filter((site) => site.circleId === id).map((site) => site.id);
      return new SiteCircle(id, CoercionUtils.toString(row.name), siteIds, CircleSignInSettings.fromRow(row, siteIds));
    });
  }

  async create(input: Record<string, unknown>): Promise<SiteCircle> {
    const id = randomUUID();
    const { name, sites } = await this.validate(id, input);
    const signIn = CircleSignInSettings.fromInput(input, CircleSignInSettings.fromRow({}, []), sites.map((site) => site.id));
    const accounts = await this.planAccounts(id, sites);
    await this.db.insert(SystemConstants.TABLE.SITE_CIRCLES, { id, name, ...signIn.toRow(), created_at: new Date(), updated_at: new Date() });
    await this.assign(id, sites);
    await this.accounts.apply(accounts.moves);
    return this.require(id);
  }

  async update(id: string, input: Record<string, unknown>): Promise<SiteCircle> {
    const circle = await this.require(id);
    const { name, sites } = await this.validate(id, input);
    const signIn = CircleSignInSettings.fromInput(input, circle.signIn, sites.map((site) => site.id));
    await this.keepShown(id, sites);
    const accounts = await this.planAccounts(id, sites);
    await this.admins.ensureMayJoinSites(id, sites.map((site) => site.id));
    await this.db.update(SystemConstants.TABLE.SITE_CIRCLES, { id }, { name, ...signIn.toRow(), updated_at: new Date() });
    await this.assign(id, sites);
    await this.accounts.apply(accounts.moves);
    await this.admins.sync(id);
    return this.require(id);
  }

  /** The circle goes; each of its sites is on its own again. */
  async remove(id: string): Promise<SiteCircle> {
    const circle = await this.require(id);
    await this.keepShown(id, []);
    const accounts = await this.planAccounts(id, []);
    await this.admins.removeAll(id);
    await this.sessions.removeCircle(id);
    await this.assign(id, []);
    await this.accounts.apply(accounts.moves);
    await this.db.delete(SystemConstants.TABLE.SITE_CIRCLES, { id });
    return circle;
  }

  private async require(id: string): Promise<SiteCircle> {
    const circle = (await this.list()).find((entry) => entry.id === id);
    if (!circle) throw new SiteCircleError('This circle does not exist.', 404);
    return circle;
  }

  /** Everything is checked before the first write, so a refused change changes nothing. */
  private async validate(id: string, input: Record<string, unknown>): Promise<{ name: string; sites: TenantRecord[] }> {
    const name = CoercionUtils.toString(input.name).trim();
    if (!name) throw new SiteCircleError('A circle needs a name.', 400);
    if (name.length > SiteCircleService.NAME_LIMIT) throw new SiteCircleError(`A circle name is at most ${SiteCircleService.NAME_LIMIT} characters.`, 400);
    const others = (await this.list()).filter((circle) => circle.id !== id);
    if (others.some((circle) => circle.name.toLowerCase() === name.toLowerCase())) {
      throw new SiteCircleError(`A circle named "${name}" already exists.`, 409);
    }
    const wanted = Array.isArray(input.siteIds) ? [...new Set(input.siteIds.map((entry) => CoercionUtils.toString(entry)).filter(Boolean))] : [];
    if (!wanted.length) throw new SiteCircleError('Choose at least one site for the circle.', 400);
    const all = await this.tenants.list();
    const sites = wanted.map((siteId) => {
      const site = all.find((entry) => entry.id === siteId);
      if (!site) throw new SiteCircleError(`Site "${siteId}" does not exist.`, 400);
      const holder = others.find((circle) => circle.id === site.circleId);
      if (holder) throw new SiteCircleError(`Site "${site.slug}" is already in the circle "${holder.name}".`, 409);
      return site;
    });
    return { name, sites };
  }

  /** A site shown under another's domain shares its circle; neither may leave while it is shown there. */
  private async keepShown(circleId: string, sites: TenantRecord[]): Promise<void> {
    const staying = new Set(sites.map((site) => site.id));
    const all = (await this.tenants.list()).filter((site) => site.circleId === circleId);
    for (const site of all.filter((entry) => entry.publicAddress)) {
      const parent = all.find((entry) => entry.storefrontHosts().includes(site.publicAddress!.host));
      if (!staying.has(site.id) || (parent && !staying.has(parent.id))) throw new SiteCircleError(`Site "${site.slug}" is shown at ${site.publicAddress}: clear its public address first.`, 409);
    }
  }

  /** Where every account will belong once `circleId` holds exactly `sites`; refused if two would share a name. */
  private async planAccounts(circleId: string, sites: TenantRecord[]): Promise<AccountScopePlan> {
    const wanted = new Set(sites.map((site) => site.id));
    const scopes = new Map((await this.tenants.list()).map((site) => {
      const circle = wanted.has(site.id) ? circleId : site.circleId === circleId ? '' : site.circleId;
      return [site.id, AccountScope.forSite(site.id, circle)];
    }));
    const plan = AccountScopePlan.for(await this.accounts.accounts(), scopes);
    if (plan.clashes.length) {
      const shown = plan.clashes.slice(0, 5).join(', ');
      throw new SiteCircleError(`Nothing changed: ${plan.clashes.length} email(s) or username(s) would belong to two accounts (${shown}).`, 409);
    }
    return plan;
  }

  /** Brings the circle's sites to exactly `sites`. */
  private async assign(circleId: string, sites: TenantRecord[]): Promise<void> {
    const wanted = new Set(sites.map((site) => site.id));
    for (const site of await this.tenants.list()) {
      const member = site.circleId === circleId;
      if (member !== wanted.has(site.id)) await this.tenants.setCircle(site.id, member ? '' : circleId);
    }
  }
}
