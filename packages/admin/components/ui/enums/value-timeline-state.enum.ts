import { Enum } from '@fromcode119/react-class-components';

/** Where a stretch of a {@link ValueTimeline} stands: over, in force, or to come. */
export class ValueTimelineState extends Enum {
  static readonly PAST = new ValueTimelineState('past');
  static readonly NOW = new ValueTimelineState('now');
  static readonly NEXT = new ValueTimelineState('next');

  private constructor(value: string) {
    super(value);
  }

  /** A plugin bundle passes a plain string and is never type-checked against the framework; unknown reads as to come. */
  static resolve(value: unknown): ValueTimelineState {
    if (value instanceof ValueTimelineState) return value;
    return (ValueTimelineState.fromValue(String(value ?? '').trim().toLowerCase()) as ValueTimelineState | undefined) ?? ValueTimelineState.NEXT;
  }
}
