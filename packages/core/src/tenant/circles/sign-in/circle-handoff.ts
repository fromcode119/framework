import { CoercionUtils } from '@core/utils/coercion-utils';

/** What a spent one-time code carried from one site of a circle to another. */
export class CircleHandoff {
  constructor(
    readonly userId: string,
    /** The shared sign-in the target joins; empty when the code asks the sign-in site to open one. */
    readonly circleSessionId: string,
    /** The site session the code was made from; empty when it was made from the shared sign-in. */
    readonly sourceTokenId: string,
  ) {}

  static from(row: Record<string, unknown>): CircleHandoff {
    return new CircleHandoff(
      CoercionUtils.toString(row.user_id),
      CoercionUtils.toString(row.circle_session_id),
      CoercionUtils.toString(row.source_token_id),
    );
  }
}
