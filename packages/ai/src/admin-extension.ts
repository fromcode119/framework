import { AssistantChat } from '@ai/chat/assistant-chat.client';
import { IAdminExtensionBridge } from '@ai/interfaces/admin-extension-bridge.interface';

export class AdminExtensionRegistry {
  static registerAdminExtension(bridge: IAdminExtensionBridge) {
      // Register Fromcode Intelligence UI component to admin.minimal.root slot
      bridge.registerSlotComponent('admin.minimal.root', AssistantChat, 'ai', 100);
  }
}
