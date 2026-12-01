import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { CircleRecord } from '@/lib/tenants/circle-record';

/** The admin's client for `/system/admin/circles`. Platform-admin calls only. */
export class CirclesClient {
  static async list(): Promise<CircleRecord[]> {
    const response = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.CIRCLES, { noDedupe: true });
    return CircleRecord.fromList(response?.circles);
  }

  /** Creates the circle when `id` is empty, changes it otherwise. */
  static async save(id: string, input: { name: string; siteIds: string[] }): Promise<CircleRecord> {
    return CircleRecord.from(id
      ? await AdminApi.patch(AdminConstants.ENDPOINTS.SYSTEM.CIRCLE(id), input)
      : await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.CIRCLES, input));
  }

  static async remove(id: string): Promise<void> {
    await AdminApi.delete(AdminConstants.ENDPOINTS.SYSTEM.CIRCLE(id));
  }
}
