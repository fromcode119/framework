import { CoercionUtils } from '@fromcode119/core/client';

/** One administrator of a circle, as the api names them. */
export class CircleAdminRecord {
  private constructor(readonly userId: string, readonly email: string) {}

  static fromList(raw: unknown): CircleAdminRecord[] {
    return Array.isArray(raw)
      ? raw.map((entry) => new CircleAdminRecord(CoercionUtils.toString(entry?.userId), CoercionUtils.toString(entry?.email)))
      : [];
  }
}
