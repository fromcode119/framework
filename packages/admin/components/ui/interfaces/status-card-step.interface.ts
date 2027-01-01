import { ReactNode } from 'react';
import { ValueTimelineState } from '@/components/ui/enums/value-timeline-state.enum';

/** One step of the work a {@link StatusCard} reports: over, being done, or still to come. */
export interface IStatusCardStep {
  key: string;
  label: ReactNode;
  state: ValueTimelineState | string;
}
