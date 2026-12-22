import { ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Bridge } from '@fromcode119/react-class-components';
import { RecordPanelStack } from '@/components/record-panel/view/record-panel-stack.client';

/** Reads the address's query for {@link RecordPanelStack}, which draws the records it names. */
export class RecordPanelHost extends Bridge<{ search: string }> {
  protected read(): { search: string } {
    return { search: useSearchParams()?.toString() || '' };
  }

  protected present(values: { search: string }): ReactNode {
    return <RecordPanelStack search={values.search} />;
  }
}
