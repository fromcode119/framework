import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { CircleAdminRecord } from '@/lib/tenants/circle-admin-record';
import { CircleRecord } from '@/lib/tenants/circle-record';
import type { CircleDraft } from '@/lib/tenants/circle-draft';

/** The admin's client for `/system/admin/circles`. Platform-admin calls only. */
export class CirclesClient {
  static async list(): Promise<CircleRecord[]> {
    const response = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.CIRCLES, { noDedupe: true });
    return CircleRecord.fromList(response?.circles);
  }

  /** Creates the circle when `id` is empty, changes it otherwise. */
  static async save(id: string, input: CircleDraft): Promise<CircleRecord> {
    return CircleRecord.from(id
      ? await AdminApi.patch(AdminConstants.ENDPOINTS.SYSTEM.CIRCLE(id), input)
      : await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.CIRCLES, input));
  }

  static async remove(id: string): Promise<void> {
    await AdminApi.delete(AdminConstants.ENDPOINTS.SYSTEM.CIRCLE(id));
  }

  static async admins(id: string): Promise<CircleAdminRecord[]> {
    const response = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.CIRCLE_ADMINS(id), { noDedupe: true });
    return CircleAdminRecord.fromList(response?.admins);
  }

  static async addAdmin(id: string, email: string): Promise<CircleAdminRecord[]> {
    const response = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.CIRCLE_ADMINS(id), { email });
    return CircleAdminRecord.fromList(response?.admins);
  }

  static async removeAdmin(id: string, userId: string): Promise<CircleAdminRecord[]> {
    const response = await AdminApi.delete(AdminConstants.ENDPOINTS.SYSTEM.CIRCLE_ADMIN(id, userId));
    return CircleAdminRecord.fromList(response?.admins);
  }
}
