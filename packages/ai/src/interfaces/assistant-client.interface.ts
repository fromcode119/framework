import { IAssistantChatParams } from '@ai/interfaces/assistant-chat-params.interface';
import { IAssistantChatResponse } from '@ai/interfaces/assistant-chat-response.interface';

export interface IAssistantClient {
  chat: (params: IAssistantChatParams) => Promise<IAssistantChatResponse>;
}
