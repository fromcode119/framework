import { ComponentType } from 'react';

/** The console kit's parts, as the console hands them over. This package cannot import the console that depends on it. */
export interface IChatKit {
  Button: ComponentType<any>;
  ChangeCard: ComponentType<any>;
  ChatComposer: ComponentType<any>;
  ChatFrame: ComponentType<any>;
  ChatMessage: ComponentType<any>;
  ChatSuggestions: ComponentType<any>;
  ChatText: ComponentType<any>;
  ChatThreadList: ComponentType<any>;
  ConfirmDialog: ComponentType<any>;
  PagePane: ComponentType<any>;
}
