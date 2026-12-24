import { IAssistantScreen } from '@ai/admin-assistant-runtime/interfaces/assistant-screen.interface';
import { IAssistantChangeRow } from '@ai/admin-assistant-runtime/interfaces/assistant-change-row.interface';

/** What a proposed change will do, read from a dry run of the tool — never from the model's words. */
export interface IAssistantChangePreview {
  title: string;
  /** The name of the record it is about, as people know it. */
  recordName?: string;
  rows: IAssistantChangeRow[];
  /** Values that were proposed with these and not saved, because the person left them out; `place` is where each stood among them. */
  leftOut?: Array<IAssistantChangeRow & { place: number }>;
  /** The record or the screen it is about, with where it opens in the console. */
  target?: IAssistantScreen;
}
