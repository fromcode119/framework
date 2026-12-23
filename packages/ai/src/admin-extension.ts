import { AdminAssistantPage } from '@ai/view/admin-assistant-page.client';
import { IAdminExtensionBridge } from '@ai/interfaces/admin-extension-bridge.interface';

export class AdminExtensionRegistry {
  static registerAdminExtension(bridge: IAdminExtensionBridge) {
      // Register Fromcode Intelligence UI component to admin.minimal.root slot
      bridge.registerSlotComponent('admin.minimal.root', AdminAssistantPage, 'ai', 100);

      // Register AI integration config UI slot (if integration settings page exists)
      // This will be used by Settings > Integrations to show AI-specific config
      // bridge.registerSlotComponent('admin.integrations.ai', AiIntegrationSettings, 'ai', 100);

  }
}
