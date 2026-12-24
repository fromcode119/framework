import { IAssistantChangeRow } from '@ai/admin-assistant-runtime/interfaces/assistant-change-row.interface';
import { IChatChange } from '@ai/chat/interfaces/chat-change.interface';
import { IValuePair } from '@ai/chat/interfaces/value-pair.interface';

/** One changed value of an answer, with its number across all the changes of that answer. */
export interface IChatPlace {
  id: string;
  number: number;
  change: IChatChange;
  row: IAssistantChangeRow;
  pairs: IValuePair[];
  /** It was left out when the rest was saved. */
  leftOut: boolean;
}
