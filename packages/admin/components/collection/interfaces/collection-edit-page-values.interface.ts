import { useRouter } from 'next/navigation';
import { IRecordPanel } from '@/components/record-panel/interfaces/record-panel.interface';
import { ThemeHooks } from '@/components/view/use-theme.client';

/** Hook values the {@link CollectionEditPage} bridge reads and forwards to its view. */
export interface ICollectionEditPageValues {
  route: { pluginSlug: string; slug: string; id: string };
  router: ReturnType<typeof useRouter>;
  searchParams: URLSearchParams;
  collections: any;
  settings: any;
  theme: ReturnType<typeof ThemeHooks.useTheme>['theme'];
  /** The signed-in user — what they may do to this record decides which actions are offered. */
  user: any;
  /** The selected admin appearance, which may draw the record editor itself. */
  appearanceId: string;
  /** Set when the record is drawn in the panel, over another page. */
  panel?: IRecordPanel;
}
