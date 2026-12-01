import { CoercionUtils } from '@core/utils/coercion-utils';

/** One browser's shared sign-in across a circle. */
export class CircleSession {
  constructor(
    readonly id: string,
    readonly circleId: string,
    readonly userId: string,
    readonly expiresAt: Date,
  ) {}

  static from(row: Record<string, unknown>): CircleSession {
    return new CircleSession(
      CoercionUtils.toString(row.id),
      CoercionUtils.toString(row.circle_id),
      CoercionUtils.toString(row.user_id),
      new Date(row.expires_at as string),
    );
  }
}
