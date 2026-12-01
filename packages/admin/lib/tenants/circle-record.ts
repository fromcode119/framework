import { CoercionUtils } from '@fromcode119/core/client';

/** One circle as `/system/admin/circles` describes it. */
export class CircleRecord {
  private constructor(
    readonly id: string,
    readonly name: string,
    readonly siteIds: string[],
    readonly signInPage: string,
    readonly signInSiteId: string,
    readonly recognition: string,
  ) {}

  static from(raw: unknown): CircleRecord {
    const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return new CircleRecord(
      CoercionUtils.toString(input.id),
      CoercionUtils.toString(input.name),
      Array.isArray(input.siteIds) ? input.siteIds.map((id) => CoercionUtils.toString(id)) : [],
      CoercionUtils.toString(input.signInPage),
      CoercionUtils.toString(input.signInSiteId),
      CoercionUtils.toString(input.recognition),
    );
  }

  static fromList(raw: unknown): CircleRecord[] {
    return Array.isArray(raw) ? raw.map((entry) => CircleRecord.from(entry)) : [];
  }
}
