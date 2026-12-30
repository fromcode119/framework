import { Enum } from '@fromcode119/react-class-components';

/** Why the model gave no answer, so the console can say it in the person's language. */
export class AssistantFailureReason extends Enum {
  static readonly NOT_CONNECTED = new AssistantFailureReason('notConnected', /not configured/i);
  static readonly CREDIT = new AssistantFailureReason('credit', /insufficient_quota|credit balance|billing|exceeded your current quota/i);
  static readonly BUSY = new AssistantFailureReason('busy', /\b429\b|rate.?limit|overloaded|high demand|\b529\b/i);
  static readonly KEY = new AssistantFailureReason('key', /api.?key|\b401\b|\b403\b|unauthorized|authentication/i);
  static readonly MODEL = new AssistantFailureReason('model', /model.*(not found|does not exist|not supported|no longer available)|(not found|unknown).*model/i);
  static readonly UNREACHABLE = new AssistantFailureReason('unreachable', /fetch failed|econnrefused|enotfound|etimedout|timed? ?out|network/i);
  static readonly OTHER = new AssistantFailureReason('other', /^/);

  private constructor(value: string, private readonly pattern: RegExp) {
    super(value);
  }

  /** The first reason whose words are in the provider's message; the order above is from the exact to the general. */
  static of(message: string): AssistantFailureReason {
    return AssistantFailureReason.members().find((entry) => entry.pattern.test(message)) ?? AssistantFailureReason.OTHER;
  }

  private static members(): AssistantFailureReason[] {
    return [
      AssistantFailureReason.NOT_CONNECTED, AssistantFailureReason.CREDIT, AssistantFailureReason.BUSY, AssistantFailureReason.KEY,
      AssistantFailureReason.MODEL, AssistantFailureReason.UNREACHABLE, AssistantFailureReason.OTHER,
    ];
  }
}
