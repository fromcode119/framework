import { IAssistantScreen } from '@ai/admin-assistant-runtime/interfaces/assistant-screen.interface';
import { IPagePlace } from '@ai/chat/interfaces/page-place.interface';

/** What stands beside the chat: a record, a list or a screen, and the changed places on it. Without a screen, the site's home page. */
export interface IPaneSubject {
  /** The same key is the same thing in the same state: nothing is loaded again for it. */
  key: string;
  screen?: IAssistantScreen;
  name?: string;
  places: IPagePlace[];
  /** The changes are carried out, so the page already reads as they left it. */
  done: boolean;
  /** The number to bring into view; `at` makes pressing it twice bring it back twice. */
  focus?: { number: number; at: number };
}
