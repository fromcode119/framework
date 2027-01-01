import { SystemConstants } from '@core/constants/system.constants';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { TenantState } from '@core/enums/tenant-state.enum';
import { TenantVisibility } from '@core/enums/tenant-visibility.enum';
import { TenantRecord } from '@core/tenant/tenant-record';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * What becomes of a sold site when its buyer's plan ends, as the selling site's record says: it closes to
 * visitors that moment, and the stated number of days later it is archived. Nothing is ever deleted here.
 * A plan taken again, before or after the archiving, puts the site back as it was.
 */
export class SoldSiteClosing {
  private static readonly DAY = 86_400_000;

  constructor(private readonly db: any) {}

  /** `paid`: whether the buyer holds a plan now. Does nothing for a seller that does not close what it sold. */
  async follow(seller: string, workspaceIds: readonly string[], paid: boolean): Promise<void> {
    const keys = SystemConstants.META_KEY;
    const [closes, days] = await this.db.withTenant(seller, async () => [await this.setting(keys.SIGNUP_WORKSPACE_CLOSES), await this.setting(keys.SIGNUP_WORKSPACE_ARCHIVE_DAYS)]);
    if (!CoercionUtils.toBoolean(closes, false)) return;
    for (const id of workspaceIds) {
      const [sale, site] = [await WorkspaceSale.read(this.db, id), await TenantResolverService.shared(this.db).resolveById(id)];
      if (!sale || !site) continue;
      if (paid && sale.closedFrom) await this.open(site, sale);
      else if (!paid && !sale.closedFrom) await this.close(site, sale);
      else if (!paid) await this.age(site, sale, CoercionUtils.toNumber(days, 0));
    }
  }

  private async setting(key: string): Promise<unknown> {
    return (await this.db.findOne(SystemConstants.TABLE.META, { key }))?.value;
  }

  private async close(site: TenantRecord, sale: WorkspaceSale): Promise<void> {
    await sale.with({ closedFrom: String(site.visibility.value), closedAt: new Date().toISOString(), archivedAt: '' }).write(this.db, site.id);
    await this.update(site.id, { visibility: TenantVisibility.PRIVATE.value });
  }

  /** As it was before the closing. A site its operator suspended stays suspended. */
  private async open(site: TenantRecord, sale: WorkspaceSale): Promise<void> {
    await sale.with({ closedFrom: '', closedAt: '', archivedAt: '' }).write(this.db, site.id);
    await this.update(site.id, { visibility: sale.closedFrom, ...(site.isArchived ? { state: TenantState.ACTIVE.value } : {}) });
  }

  /**
   * Archives a closed site once its days are over — once: one its operator makes active again stays so. A site
   * closed before the day was written down has its days counted from now, never from a guess.
   */
  private async age(site: TenantRecord, sale: WorkspaceSale, days: number): Promise<void> {
    const closedAt = Date.parse(sale.closedAt);
    if (Number.isNaN(closedAt)) return sale.with({ closedAt: new Date().toISOString() }).write(this.db, site.id);
    if (sale.archivedAt || !(days > 0) || Date.now() < closedAt + days * SoldSiteClosing.DAY || !(site.isActive || site.isArchived)) return;
    await this.update(site.id, { state: TenantState.ARCHIVED.value });
    await sale.with({ archivedAt: new Date().toISOString() }).write(this.db, site.id);
  }

  private async update(siteId: string, patch: Record<string, unknown>): Promise<void> {
    await this.db.withPlatformAdmin(() => this.db.update(SystemConstants.TABLE.TENANTS, { id: siteId }, { ...patch, updated_at: new Date() }));
    TenantResolverService.shared(this.db).invalidate();
  }
}
