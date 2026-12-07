import path from 'path';
import { CoercionUtils, TenantIdRenamer, TenantIdentity } from '@fromcode119/core';
import { SiteSupport } from '@api/services/tenants/site-support';
import { TenantArchiveAdmin } from '@api/services/tenants/tenant-archive-admin';

/** Changing a site's id — the one operation that rewrites the key every other one relies on. */
export abstract class TenantIdAdmin extends TenantArchiveAdmin {
  /**
   * Gives a site a new id. An export is written first, as for a deletion: the archive is what "undo"
   * means if anything outside the database refers to the old id. The typed slug is the confirmation.
   */
  async changeId(id: string, newIdInput: string, confirmSlug: string, actor: Record<string, unknown>): Promise<{ id: string; archive: string; rows: Record<string, number>; directories: string[]; sales: number; sessions: number }> {
    SiteSupport.assert();
    const tenant = await this.requireTenant(id);
    if (CoercionUtils.toString(confirmSlug) !== tenant.slug) {
      throw new Error(`Type the site's slug ("${tenant.slug}") to confirm changing its id.`);
    }
    const newId = TenantIdentity.id(newIdInput);
    if (newId === tenant.id) throw new Error(`The site's id is already "${newId}".`);
    if (await this.registry.get(newId)) throw new Error(`A site with the id "${newId}" already exists.`);
    const exported = await this.writeArchive(tenant);
    const archive = path.basename(exported.archivePath);
    const outcome = await new TenantIdRenamer(this.db, this.uploadsDir).rename(tenant.id, newId);
    this.registry.forgetRenamed(tenant.id, newId);
    await this.record('tenant.change-id', tenant.slug, actor, { from: tenant.id, to: newId, archive, ...outcome });
    await this.gateway.notify();
    return { id: newId, archive, ...outcome };
  }
}
