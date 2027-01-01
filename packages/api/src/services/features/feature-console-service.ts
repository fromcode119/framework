import { Request } from 'express';
import { AuditOutcome, Feature, FeatureAccess, FeatureAudience, FeatureAudienceKind, FeatureRule, LocalizationUtils, PluginAccountRoles, PluginManager } from '@fromcode119/core';
import { FeaturePeople } from '@api/services/features/feature-people';
import { AdminConsoleLocale } from '@api/services/system/admin-console-locale';
import { AdminSchemaLocalization } from '@api/services/system/admin-schema-localization';
import { TenantUserScope } from '@api/services/request/tenant-user-scope';
import { RoleManagementService } from '@api/services/role-management-service';
import { SiteRoleScope } from '@api/services/tenants/site-role-scope';
import { PlatformRoleHolders } from '@api/services/platform-role-holders';

/** What Settings → Who sees what shows and changes, for the site the request stands in. */
export class FeatureConsoleService {
  /** How many of a role's people are named beside it. */
  private static readonly NAMED = 3;
  readonly access: FeatureAccess;
  private readonly db: any;

  constructor(private readonly manager: PluginManager) {
    this.db = (manager as any).db;
    this.access = new FeatureAccess(manager as any);
  }

  async overview(req: Request): Promise<Record<string, unknown>> {
    const [locale, rules, people, roles] = await Promise.all([
      AdminConsoleLocale.resolve(this.manager, req), this.access.rules.all(), this.people(req), this.roles(req),
    ]);
    const features = this.access.catalog.list();
    const known = new Set(features.map((feature) => feature.id));
    const kept = [...rules.values()];
    const chosen = kept.flatMap((rule) => [...rule.people, ...[rule.audience, rule.previous].filter((audience) => audience.kind === FeatureAudienceKind.PEOPLE).flatMap((audience) => audience.members)]);
    return {
      features: features.map((feature) => this.present(feature, rules.get(feature.id), locale)),
      unused: kept.filter((rule) => !known.has(rule.featureId)).map((rule) => ({
        id: rule.featureId, name: LocalizationUtils.resolveLabel(rule.name, locale) || rule.featureId, owner: rule.ownerName, audience: rule.audience.toRecord(), changedAt: rule.changedAt,
      })),
      roles,
      groups: this.access.groups.list().map((group) => ({ id: group.id, label: LocalizationUtils.resolveLabel(group.labels, locale) || group.label })),
      people: await people.byIds(chosen),
    };
  }

  /** Saves a choice. Answers what is wrong with it, or null once it is saved. */
  async save(req: Request, feature: Feature, sent: unknown): Promise<string | null> {
    const kind = FeatureAudienceKind.of((sent as { kind?: unknown } | null)?.kind);
    if (!kind) return 'audience_unknown';
    const audience = FeatureAudience.from(sent);
    if (!audience.isComplete) return 'audience_incomplete';
    if (kind === FeatureAudienceKind.PEOPLE) {
      const rule = await this.access.rules.current(feature.id);
      const before = new Set([...(rule?.people ?? []), ...(rule?.previous.members ?? []), ...(await this.access.audienceOf(feature)).members]);
      const people = new Set((await (await this.people(req)).byIds(audience.members)).map((person) => person.id));
      // Somebody already chosen may have left the site; keeping them opens nothing new to them.
      if (audience.members.some((id) => !people.has(id) && !before.has(id))) return 'person_unknown';
    }
    if (kind === FeatureAudienceKind.ROLE && !(await this.roles(req)).some((role) => role.slug === audience.members[0])) return 'role_unknown';
    if (kind === FeatureAudienceKind.GROUP && !this.access.groups.list().some((group) => group.id === audience.members[0])) return 'group_unknown';
    await this.write(req, feature, audience);
    return null;
  }

  async removeUnused(req: Request, id: string): Promise<boolean> {
    if (this.access.catalog.find(id) || !(await this.access.rules.current(id))) return false;
    await this.access.rules.remove(id);
    this.audit(req, 'feature.audience.remove', id, {});
    return true;
  }

  async check(req: Request, feature: Feature, personId: string, sent: unknown): Promise<Record<string, unknown> | null> {
    const [person] = await (await this.people(req)).byIds([personId]);
    if (!person) return null;
    const answer = await this.access.explain(sent ? FeatureAudience.from(sent) : await this.access.audienceOf(feature), person.id);
    return { person, open: answer.open, reason: String(answer.reason.value) };
  }

  async searchPeople(req: Request, typed: string): Promise<unknown[]> {
    return (await this.people(req)).search(typed);
  }

  async one(req: Request, feature: Feature): Promise<Record<string, unknown>> {
    return this.present(feature, await this.access.rules.current(feature.id) ?? undefined, await AdminConsoleLocale.resolve(this.manager, req));
  }

  private present(feature: Feature, rule: FeatureRule | undefined, locale: string): Record<string, unknown> {
    const { name, description, settingsTab } = feature.declaration;
    return {
      id: feature.id,
      name: LocalizationUtils.resolveLabel(name, locale),
      description: LocalizationUtils.resolveLabel(description, locale),
      settingsTab: String(settingsTab ?? ''),
      owner: { kind: String(feature.ownerKind.value), slug: feature.ownerSlug, name: this.ownerName(feature, locale) },
      audience: (rule?.audience ?? feature.start).toRecord(),
      previous: rule && !rule.previous.equals(rule.audience) ? rule.previous.toRecord() : null,
      people: rule?.people ?? [],
      changedAt: rule?.changedAt ?? '',
    };
  }

  private ownerName(feature: Feature, locale: string): string {
    return (locale ? this.manager.i18n.translateOrFallback(`${feature.ownerSlug}.admin.label`, '', {}, locale) : '') || feature.ownerName;
  }

  private async write(req: Request, feature: Feature, audience: FeatureAudience): Promise<void> {
    const from = (await this.access.audienceOf(feature)).toRecord();
    await this.access.rules.save(feature, audience);
    this.audit(req, 'feature.audience.update', feature.id, { from, to: audience.toRecord() });
  }

  private audit(req: Request, action: string, id: string, details: Record<string, unknown>): void {
    const user = (req as { user?: { id?: unknown; email?: unknown } }).user;
    void this.manager.audit.logAction('system', action, id, AuditOutcome.ALLOWED, { userId: user?.id, email: user?.email, ...details });
  }

  private async people(req: Request): Promise<FeaturePeople> {
    return new FeaturePeople(this.db, await TenantUserScope.of(req, this.db));
  }

  private async roles(req: Request): Promise<Array<{ slug: string; name: string; description: string; users: number; names: string[] }>> {
    const [roles, site, people] = await Promise.all([new RoleManagementService(this.db).getRoles(), SiteRoleScope.current(this.db), this.people(req)]);
    const holders = site ?? await PlatformRoleHolders.read(this.db);
    // Every new account gets these, whether or not an extension of this site describes them.
    const given = PluginAccountRoles.DEFAULT.filter((slug) => !roles.some((role) => role.slug === slug))
      .map((slug) => ({ slug, name: '', description: '', users: holders.holdersOf(slug) }));
    const worded = await AdminSchemaLocalization.roles(this.manager, [...roles, ...given], req);
    return Promise.all(worded.map(async (role) => ({
      slug: role.slug,
      name: role.name,
      description: String(role.description ?? ''),
      users: role.users,
      names: (await people.byIds(holders.holderIds(role.slug).slice(0, FeatureConsoleService.NAMED).map(String))).map((person) => person.name),
    })));
  }
}
