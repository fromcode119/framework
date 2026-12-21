import { CoercionUtils } from '@fromcode119/core';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { SiteInventory } from '@/lib/tenants/site-inventory';
import { SiteRecord } from '@/lib/tenants/site-record';
import { SiteMember } from '@/lib/tenants/site-member';

/**
 * The admin's client for `/system/admin/tenants`. Every call is a platform-admin call; a 403 here
 * means the account is not one, and the pages show that rather than an empty table.
 */
export class SitesClient {
  private static readonly CHUNK_SIZE_BYTES = 4 * 1024 * 1024;

  /** `sitesSupported`: whether this database keeps sites apart — false on a single-site install. */
  /** `currentSite`: the site this installation itself becomes when the next site is created, or null. */
  static async list(): Promise<{ multiTenant: boolean; sitesSupported: boolean; sites: SiteRecord[]; inventory: SiteInventory; currentSite: { slug: string; primaryHost: string } | null }> {
    const response = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.TENANTS, { noDedupe: true });
    const current = response?.currentSite;
    return {
      multiTenant: response?.multiTenant === true,
      sitesSupported: response?.sitesSupported === true,
      sites: SiteRecord.fromList(response?.tenants),
      inventory: SiteInventory.from(response?.installed),
      currentSite: current?.slug ? { slug: CoercionUtils.toString(current.slug), primaryHost: CoercionUtils.toString(current.primaryHost) } : null,
    };
  }

  static async get(id: string): Promise<SiteRecord> {
    return SiteRecord.from(await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.TENANT(id), { noDedupe: true }));
  }

  /** `restart` is set when this was the FIRST site: the api restarts itself so sites take effect. */
  static async create(input: Record<string, unknown>): Promise<{ site: SiteRecord; restart: { restarting: boolean; exitInMs: number } | null }> {
    const response = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.TENANTS, input);
    return { site: SiteRecord.from(response), restart: response?.restart ?? null };
  }

  static async update(id: string, patch: Record<string, unknown>): Promise<SiteRecord> {
    return SiteRecord.from(await AdminApi.patch(AdminConstants.ENDPOINTS.SYSTEM.TENANT(id), patch));
  }

  static async exportSite(id: string): Promise<{ filename: string; rows: number }> {
    const response = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.TENANT_EXPORT(id), {});
    return { filename: String(response?.backup?.filename || ''), rows: Number(response?.manifest?.tables?.reduce?.((sum: number, t: any) => sum + Number(t?.rows || 0), 0) ?? 0) };
  }

  /**
   * A link that opens this site even though it is not published — once, for whoever follows it.
   *
   * The admin cannot simply navigate to the site: its session cookie is host-scoped, so the
   * storefront sees an anonymous visitor and answers the holding page. This asks the api to mint a
   * one-time token, and the storefront exchanges it for a cookie of its own on arrival. `path` is the
   * page to land on (one draft); the home page when omitted.
   */
  static async previewLink(id: string, path: string = ''): Promise<string> {
    const response = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.SITE_PREVIEW_SESSION(id), path ? { path } : {});
    return CoercionUtils.toString(response?.url);
  }

  /** Rebuilds the site's pages from its theme's seed and its plugins' default page contracts. */
  static async materializePages(id: string): Promise<{ pages: number; themeSeeded: boolean; warnings: string[] }> {
    const response = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.TENANT_PAGES(id), {});
    return {
      pages: CoercionUtils.toNumber(response?.pages),
      themeSeeded: response?.themeSeeded === true,
      warnings: Array.isArray(response?.warnings) ? response.warnings.map((w: unknown) => CoercionUtils.toString(w)) : [],
    };
  }

  static async remove(id: string, confirmSlug: string): Promise<{ archive: string; files: number; deleted: Record<string, number> }> {
    return AdminApi.delete(AdminConstants.ENDPOINTS.SYSTEM.TENANT(id), { body: JSON.stringify({ confirmSlug }), headers: { 'Content-Type': 'application/json' } });
  }

  /** Gives the site a new id; an export is written first. The typed slug is the confirmation. */
  static async changeId(id: string, newId: string, confirmSlug: string): Promise<{ id: string; archive: string }> {
    const response = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.TENANT_CHANGE_ID(id), { newId, confirmSlug });
    return { id: CoercionUtils.toString(response?.id), archive: CoercionUtils.toString(response?.archive) };
  }

  /** One page of a site's members. The roster is unbounded, so it is never fetched whole. */
  static async members(id: string, options: { q?: string; limit?: number; offset?: number } = {}): Promise<{ members: SiteMember[]; total: number }> {
    const query = new URLSearchParams();
    if (options.q) query.set('q', options.q);
    if (options.limit) query.set('limit', String(options.limit));
    if (options.offset) query.set('offset', String(options.offset));
    const suffix = query.toString();
    const response = await AdminApi.get(
      `${AdminConstants.ENDPOINTS.SYSTEM.TENANT_MEMBERS_LIST(id)}${suffix ? `?${suffix}` : ''}`,
      { noDedupe: true },
    );
    return {
      members: Array.isArray(response?.members) ? response.members.map((m: unknown) => SiteMember.from(m)) : [],
      total: CoercionUtils.toNumber(response?.total),
    };
  }

  static async addMember(id: string, email: string, roles: string[]): Promise<SiteRecord> {
    return SiteRecord.from(await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.TENANT_MEMBERS(id), { email, roles }));
  }

  static async removeMember(id: string, userId: string): Promise<SiteRecord> {
    return SiteRecord.from(await AdminApi.delete(AdminConstants.ENDPOINTS.SYSTEM.TENANT_MEMBER(id, userId)));
  }

  /** Chunked, like every other archive upload in the admin. Resolves to the upload session id. */
  static async uploadArchive(file: File, onProgress: (percent: number) => void): Promise<string> {
    const estimatedChunks = Math.max(1, Math.ceil(file.size / SitesClient.CHUNK_SIZE_BYTES));
    const session = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.TENANTS_IMPORT_SESSION, {
      originalFilename: file.name, totalSizeBytes: file.size, totalChunks: estimatedChunks,
    }) as { uploadId: string; chunkSizeBytes?: number; totalChunks?: number };
    const chunkSize = Math.max(1, Number(session.chunkSizeBytes || SitesClient.CHUNK_SIZE_BYTES));
    const totalChunks = Math.max(1, Number(session.totalChunks || estimatedChunks));
    for (let index = 0; index < totalChunks; index += 1) {
      const start = index * chunkSize;
      const end = Math.min(file.size, start + chunkSize);
      const form = new FormData();
      form.append('chunk', file.slice(start, end), `${file.name}.part-${index}`);
      form.append('uploadId', session.uploadId);
      form.append('chunkIndex', String(index));
      form.append('totalChunks', String(totalChunks));
      await AdminApi.upload(AdminConstants.ENDPOINTS.SYSTEM.TENANTS_IMPORT_CHUNK, form, {
        onProgress: (state) => onProgress(file.size ? Math.min(100, Math.round(((start + state.loadedBytes) / file.size) * 100)) : 100),
      });
    }
    onProgress(100);
    return session.uploadId;
  }

  static async previewImport(uploadId: string, tenant: Record<string, unknown>): Promise<Record<string, any>> {
    return AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.TENANTS_IMPORT_PREVIEW, { uploadId, tenant });
  }

  /** `transitPassphrase` is required only when the archive says its secrets were sealed for transit. */
  static async executeImport(uploadId: string, tenant: Record<string, unknown>, transitPassphrase = ''): Promise<Record<string, any>> {
    return AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.TENANTS_IMPORT_EXECUTE, { uploadId, tenant, transitPassphrase });
  }

  /**
   * Restores an archive into THIS deployment while it still has no sites.
   *
   * The rows land with no owner, which is what a deployment with no sites looks like. `adopt` is the
   * step after: it stamps them with the new site and asks for the restart that turns tenancy on.
   */
  static async restoreStandalone(uploadId: string, transitPassphrase = ''): Promise<{ tables: number; rows: number; warnings: string[] }> {
    return AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.TENANTS_IMPORT_STANDALONE, { uploadId, transitPassphrase });
  }

  static async adopt(tenant: Record<string, unknown>): Promise<Record<string, any>> {
    return AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.TENANTS_ADOPT, tenant);
  }
}
