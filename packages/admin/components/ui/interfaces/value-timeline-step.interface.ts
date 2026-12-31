import { ReactNode } from 'react';
import { ValueTimelineState } from '@/components/ui/enums/value-timeline-state.enum';

/** One stretch of time in a {@link ValueTimeline}: what the value is there, and when. */
export interface IValueTimelineStep {
  key: string;
  value: ReactNode;
  /** When it holds, in words. */
  when: ReactNode;
  state: ValueTimelineState | string;
  /** A word about this stretch, such as what makes it different from the others. */
  tag?: ReactNode;
  /** Drawn in the console's positive colour: a stretch that stands apart from the usual ones. */
  accent?: boolean;
  /** Opens this stretch; without it the stretch only reads. */
  onOpen?: () => void;
}
