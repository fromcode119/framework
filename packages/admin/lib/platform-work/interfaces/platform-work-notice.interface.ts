import { NotificationType } from '@/components/enums/notification-type.enum';

/** How a piece of work ended. It stays on screen until it is closed: the work outlasts a toast's five seconds. */
export interface IPlatformWorkNotice {
  type: NotificationType;
  title: string;
  message: string;
  /** The console's own files were replaced, so the notice offers to load the page again. */
  reload?: boolean;
}
