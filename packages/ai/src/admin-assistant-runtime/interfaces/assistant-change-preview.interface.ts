import { IAssistantChangeTarget } from '@ai/admin-assistant-runtime/interfaces/assistant-change-target.interface';
import { IAssistantChangeRow } from '@ai/admin-assistant-runtime/interfaces/assistant-change-row.interface';

/** What a proposed change will do, read from a dry run of the tool — never from the model's words. */
export interface IAssistantChangePreview {
  title: string;
  rows: IAssistantChangeRow[];
  /** The record it is about, with where it opens in the console. */
  target?: IAssistantChangeTarget;
}
