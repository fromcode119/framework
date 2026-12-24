import { IAdminAssistantRuntimeOptions } from '@ai/admin-assistant-runtime/interfaces/admin-assistant-runtime-options.interface';
import { IAssistantChatInput } from '@ai/admin-assistant-runtime/interfaces/assistant-chat-input.interface';
import { IAssistantChatResult } from '@ai/admin-assistant-runtime/interfaces/assistant-chat-result.interface';
import { IAssistantExecuteInput } from '@ai/admin-assistant-runtime/interfaces/assistant-execute-input.interface';
import { IAssistantExecuteResult } from '@ai/admin-assistant-runtime/interfaces/assistant-execute-result.interface';
import { IAssistantSkillDefinition } from '@ai/admin-assistant-runtime/interfaces/assistant-skill-definition.interface';
import { IAssistantToolSummary } from '@ai/admin-assistant-runtime/interfaces/assistant-tool-summary.interface';
import { AssistantAgent } from '@ai/admin-assistant-runtime/agent/assistant-agent';
import { AdminAssistantRuntimeSkillService } from '@ai/admin-assistant-runtime-engine/admin-assistant-runtime-skill-service';
import { AdminAssistantRuntimeBridgeService } from '@ai/admin-assistant-runtime-engine/admin-assistant-runtime-bridge-service';
import { AdminAssistantRuntimeActionExecutor } from '@ai/admin-assistant-runtime-engine/admin-assistant-runtime-action-executor';

export class AdminAssistantRuntimeEngine {
  private readonly skillService: AdminAssistantRuntimeSkillService;
  private readonly bridgeService: AdminAssistantRuntimeBridgeService;
  private readonly actionExecutor: AdminAssistantRuntimeActionExecutor;

  constructor(private readonly options: IAdminAssistantRuntimeOptions) {
    this.skillService = new AdminAssistantRuntimeSkillService(options);
    this.bridgeService = new AdminAssistantRuntimeBridgeService(options);
    this.actionExecutor = new AdminAssistantRuntimeActionExecutor(options);
  }

  async listSkills(): Promise<IAssistantSkillDefinition[]> {
    return this.skillService.listSkills();
  }

  async listTools(dryRun: boolean = true): Promise<IAssistantToolSummary[]> {
    return this.bridgeService.listTools(dryRun);
  }

  async chat(input: IAssistantChatInput): Promise<IAssistantChatResult> {
    const aiClient = this.options.aiClient;
    if (!aiClient || typeof aiClient.chat !== 'function') {
      throw new Error('AI Assistant integration is not configured.');
    }

    const message = String(input?.message || '').trim();
    if (!message) {
      throw new Error('message is required');
    }

    const skills = await this.listSkills();
    return new AssistantAgent(
      this.options,
      { chat: aiClient.chat },
      await this.bridgeService.buildBridge(true),
      await this.bridgeService.buildTools(true),
      this.skillService.resolveSkillForInput(input, skills),
    ).answer({ ...input, message });
  }

  async executeActions(input: IAssistantExecuteInput): Promise<IAssistantExecuteResult> {
    return this.actionExecutor.executeActions(input, (dryRun: boolean) => this.bridgeService.buildBridge(dryRun));
  }
}
