import { RuntimeMiscHelpers } from '@ai/admin-assistant-runtime/helpers/runtime-misc-helpers';
import { IAgentToolCall } from '@ai/admin-assistant-runtime/agent/interfaces/agent-tool-call.interface';
import { IAgentTurn } from '@ai/admin-assistant-runtime/agent/interfaces/agent-turn.interface';

/** Reads a model answer. An answer in plain words is what the model wanted to say; broken JSON is not. */
export class AgentTurnReader {
  static read(content: string): IAgentTurn {
    const text = String(content || '').trim();
    const parsed = RuntimeMiscHelpers.extractJsonObject(text);
    if (!parsed && /^(```\w*\s*)?\{/.test(text)) return { message: '', toolCalls: [], asked: '', unreadable: true };
    if (!parsed || (parsed.message === undefined && parsed.toolCalls === undefined)) {
      return { message: text, toolCalls: [], asked: '' };
    }
    const calls = Array.isArray(parsed.toolCalls) ? parsed.toolCalls : [];
    return {
      message: String(parsed.message || '').trim(),
      toolCalls: calls.map((call: any) => AgentTurnReader.readCall(call)).filter((call: IAgentToolCall) => !!call.tool),
      asked: String(parsed.asked || ''),
    };
  }

  private static readCall(call: any): IAgentToolCall {
    return {
      tool: String(call?.tool || '').trim(),
      input: AgentTurnReader.objectOf(call?.input),
      title: String(call?.title || '').trim(),
      fieldNames: AgentTurnReader.objectOf(call?.fieldNames),
    };
  }

  private static objectOf(value: any): Record<string, any> {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }
}
